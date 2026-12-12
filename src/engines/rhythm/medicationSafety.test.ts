import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MedicationItem, PrayerTimeItem } from '../../types/dayrhythm';
import { MEDICATION_FOLLOW_UP_MINUTES, MEDICATION_REFILL_THRESHOLD_DAYS } from '../../types/rhythm/waveOne';
import { getDosesTakenOnDate } from '../../components/medications/chartHelpers';
import { applyDose } from '../../hooks/medications/doseMath';
import { presentAudioAlert } from '../../app/presentAudioAlert';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { isDoseTakenOn } from './medDayContext';
import { buildMedicationAlarmEntries } from './nativeAlarms';
import {
  buildNativeMedicationSafetyFields,
  computeEarliestSafeDoseAtMs,
  computeRefillAlertState,
  countDosesTakenOnDate,
  getLastTakenDoseEntry,
  isDoseBeforeEarliestSafe,
  isMinuteInSanctuary,
  listDoseLedgerEntries,
  planMedicationDoseFollowUp,
  recordDoseLedgerEntry,
  removeDoseLedgerEntry,
} from './medicationSafety';

const baseMed = (patch: Partial<MedicationItem> = {}): MedicationItem => ({
  id: 'med_1',
  name: 'فيتامين د',
  time24: '08:00',
  times24: ['08:00', '20:00'],
  doseNote: 'بعد الأكل',
  takenDateKey: '',
  calendarEventId: '',
  ...patch,
});

const PRAYERS: ReadonlyArray<Pick<PrayerTimeItem, 'id' | 'adhanMinutes' | 'isObligatory'>> = [
  { id: 'fajr', adhanMinutes: 5 * 60, isObligatory: true },
  { id: 'dhuhr', adhanMinutes: 12 * 60, isObligatory: true },
  { id: 'asr', adhanMinutes: 15 * 60, isObligatory: true },
  { id: 'maghrib', adhanMinutes: 17 * 60 + 30, isObligatory: true },
  { id: 'isha', adhanMinutes: 19 * 60, isObligatory: true },
];

describe('1A2 medicationSafety', () => {
  it('records, sorts, prunes, and removes timestamped dose ledger entries', () => {
    const t1 = Date.UTC(2026, 11, 1, 6, 15);
    const t2 = Date.UTC(2026, 11, 10, 18, 45);
    const t3 = Date.UTC(2026, 11, 12, 7, 5);

    let ledger = recordDoseLedgerEntry(undefined, { dateKey: '2026-12-01', doseKey: '08:00', takenAtMs: t1 });
    ledger = recordDoseLedgerEntry(ledger, { dateKey: '2026-12-10', doseKey: '20:00', takenAtMs: t2 });
    ledger = recordDoseLedgerEntry(ledger, { dateKey: '2026-12-12', doseKey: '08:00', takenAtMs: t3 }, '2026-12-05');

    const sorted = listDoseLedgerEntries({ doseLedger: ledger });
    expect(sorted.map((e) => e.dateKey)).toEqual(['2026-12-12', '2026-12-10']); // 2026-12-01 pruned
    expect(getLastTakenDoseEntry({ doseLedger: ledger })?.takenAtMs).toBe(t3);

    const afterUndo = removeDoseLedgerEntry(ledger, { dateKey: '2026-12-12', doseKey: '08:00' });
    expect(getLastTakenDoseEntry({ doseLedger: afterUndo })?.takenAtMs).toBe(t2);
  });

  it('LEAD-2: counts partial past-day doses from doseLog and doseLedger consistently with daily card', () => {
    const med = baseMed({
      remainingDoses: 10,
      takenDates: [], // partial day is NOT in takenDates
      doseLog: { '2026-12-11': ['08:00'] },
      doseLedger: {
        '2026-12-10|20:00': { dateKey: '2026-12-10', doseKey: '20:00', takenAtMs: Date.UTC(2026, 11, 10, 18, 10) },
      },
    });
    expect(countDosesTakenOnDate(med, '2026-12-11')).toBe(1);
    expect(countDosesTakenOnDate(med, '2026-12-10')).toBe(1);
    expect(countDosesTakenOnDate(med, '2026-12-09')).toBe(0);
    expect(isDoseTakenOn(med, '2026-12-10', '20:00')).toBe(true);
    expect(isDoseTakenOn(med, '2026-12-10', '08:00')).toBe(false);
    const undone = applyDose(med, { dateIso: '2026-12-10', todayIso: '2026-12-12', doseKey: '20:00', action: 'undo' });
    expect(countDosesTakenOnDate(undone, '2026-12-10')).toBe(0);
    expect(isDoseTakenOn(undone, '2026-12-10', '20:00')).toBe(false);
    expect(undone.remainingDoses).toBe(10); // ledger-only undo never inflates stock
  });

  it('computes earliestSafeDoseAtMs as max(scheduledAtMs, lastTaken + spacing) and returns undefined when spacing unset', () => {
    const tLast = Date.UTC(2026, 11, 12, 8, 30); // taken late at 10:30 Cairo
    const medNoSpacing = baseMed({
      minimumDoseIntervalMinutes: null,
      doseLedger: { '2026-12-12|08:00': { dateKey: '2026-12-12', doseKey: '08:00', takenAtMs: tLast } },
    });
    expect(computeEarliestSafeDoseAtMs({ med: medNoSpacing, scheduledAtMs: tLast + 60_000 })).toBeUndefined();

    const medWithSpacing = baseMed({
      minimumDoseIntervalMinutes: 360, // 6 hours
      doseLedger: { '2026-12-12|08:00': { dateKey: '2026-12-12', doseKey: '08:00', takenAtMs: tLast } },
    });
    const earlyScheduled = tLast + 240 * 60_000; // 4h later -> spacing wins
    const lateScheduled = tLast + 480 * 60_000; // 8h later -> scheduled wins

    const earliest1 = computeEarliestSafeDoseAtMs({ med: medWithSpacing, scheduledAtMs: earlyScheduled });
    expect(earliest1).toBe(tLast + 360 * 60_000);
    expect(isDoseBeforeEarliestSafe(tLast + 300 * 60_000, earliest1)).toBe(true);
    expect(isDoseBeforeEarliestSafe(tLast + 360 * 60_000, earliest1)).toBe(false);

    expect(computeEarliestSafeDoseAtMs({ med: medWithSpacing, scheduledAtMs: lateScheduled })).toBe(lateScheduled);
    expect(computeEarliestSafeDoseAtMs({ med: baseMed({ minimumDoseIntervalMinutes: 360 }) })).toBeUndefined();
  });

  it('computes 5-day refill alert state from remaining doses and daily schedule', () => {
    expect(MEDICATION_REFILL_THRESHOLD_DAYS).toBe(5);
    expect(computeRefillAlertState(baseMed({ remainingDoses: -1 }))).toMatchObject({
      tracked: false, shouldAlert: false, urgency: 'untracked',
    });
    expect(computeRefillAlertState(baseMed({ remainingDoses: 0 }))).toMatchObject({
      tracked: true, shouldAlert: true, urgency: 'empty', daysLeft: 0,
    });
    // 2 doses/day -> 10 doses = 5 days -> triggers 5-day refill alert
    expect(computeRefillAlertState(baseMed({ remainingDoses: 10 }))).toMatchObject({
      tracked: true, shouldAlert: true, urgency: 'soon', daysLeft: 5, thresholdDays: 5,
    });
    // 2 doses/day -> 12 doses = 6 days -> safe
    expect(computeRefillAlertState(baseMed({ remainingDoses: 12 }))).toMatchObject({
      tracked: true, shouldAlert: false, urgency: 'ok', daysLeft: 6,
    });
  });

  it('schedules at most ONE follow-up 30 min after unlogged dose and suppresses inside prayer/sleep sanctuary (D2)', () => {
    expect(MEDICATION_FOLLOW_UP_MINUTES).toBe(30);
    const scheduledAtMs = Date.UTC(2026, 11, 12, 8, 0);
    const occ = 'med_med_1_2026-12-12_480';
    const med = baseMed();

    const planned = planMedicationDoseFollowUp({ med, occurrenceKey: occ, scheduledAtMs, dateIso: '2026-12-12', doseKey: '08:00', isSanctuaryAt: () => false });
    expect(planned).toEqual({ occurrenceKey: `${occ}__followup`, dueAtMs: scheduledAtMs + 30 * 60_000 });
    expect(planMedicationDoseFollowUp({ med, occurrenceKey: planned!.occurrenceKey, scheduledAtMs: planned!.dueAtMs, dateIso: '2026-12-12', doseKey: '08:00', isSanctuaryAt: () => false })).toBeNull();
    expect(planMedicationDoseFollowUp({ med: baseMed({ doseLog: { '2026-12-12': ['08:00'] } }), occurrenceKey: occ, scheduledAtMs, dateIso: '2026-12-12', doseKey: '08:00', isSanctuaryAt: () => false })).toBeNull();
    expect(planMedicationDoseFollowUp({ med, occurrenceKey: occ, scheduledAtMs, dateIso: '2026-12-12', doseKey: '08:00', isSanctuaryAt: () => true })).toBeNull();
    expect(isMinuteInSanctuary({ minOfDay: 12 * 60 + 5, prayers: PRAYERS, profile: DEFAULT_LIFE_PROFILE, dateIso: '2026-12-12' })).toBe(true);
    expect(isMinuteInSanctuary({ minOfDay: 10 * 60, prayers: PRAYERS, profile: DEFAULT_LIFE_PROFILE, dateIso: '2026-12-12', isAsleepAt: (m) => m < 360 })).toBe(false);
    expect(isMinuteInSanctuary({ minOfDay: 2 * 60, prayers: PRAYERS, profile: DEFAULT_LIFE_PROFILE, dateIso: '2026-12-12', isAsleepAt: (m) => m < 360 })).toBe(true);
  });

  it('builds exact 1A0 NativeMedicationSafetyFields payload', () => {
    const tLast = Date.UTC(2026, 11, 12, 8, 0);
    const med = baseMed({
      minimumDoseIntervalMinutes: 240,
      remainingDoses: 8,
      doseLedger: { '2026-12-12|08:00': { dateKey: '2026-12-12', doseKey: '08:00', takenAtMs: tLast } },
    });
    const followUp = { occurrenceKey: 'med_med_1_2026-12-12_600__followup', dueAtMs: tLast + 150 * 60_000 };
    expect(buildNativeMedicationSafetyFields({ med, scheduledAtMs: tLast + 120 * 60_000, doseFollowUp: followUp })).toEqual({
      earliestSafeDoseAtMs: tLast + 240 * 60_000,
      minimumDoseIntervalMinutes: 240,
      remainingDoses: 8,
      doseFollowUp: followUp,
    });
  });

  it('wires doseLedger + follow-up cancel in applyDose, LEAD-2 chart parity, and Android/Windows payloads', () => {
    const tTake = Date.UTC(2026, 11, 12, 7, 15);
    const pendingFollowUp = { occurrenceKey: 'med_med_1_2026-12-12_480__followup', dueAtMs: tTake + 30 * 60_000 };
    const med = baseMed({ minimumDoseIntervalMinutes: 360, remainingDoses: 9, doseFollowUp: pendingFollowUp });

    const taken = applyDose(med, { dateIso: '2026-12-12', todayIso: '2026-12-12', doseKey: '08:00', action: 'take', takenAtMs: tTake });
    expect(taken.doseFollowUp).toBeNull();
    expect(getLastTakenDoseEntry(taken)?.takenAtMs).toBe(tTake);
    expect(getDosesTakenOnDate(taken, '2026-12-12', '2026-12-13')).toBe(1); // partial past day counted in chart!

    const alarms = buildMedicationAlarmEntries({
      medications: [taken],
      todayIso: '2026-12-12',
      nowMs: tTake,
      snoozeMinutes: 5,
      isFastingToday: false,
      fajrMin: 300,
      maghribMin: 1050,
      anchorCtx: { prayers: PRAYERS, plan: { dayStartMin: 360, bedtimeMin: 1380, weekday: 6 }, profile: DEFAULT_LIFE_PROFILE },
      msForMinuteToday: (m) => Date.UTC(2026, 11, 12, 0, 0) + (m - 120) * 60_000,
      isSilencedAt: () => false,
    });
    expect(alarms).toHaveLength(1);
    expect(alarms[0].earliestSafeDoseAtMs).toBe(alarms[0].triggerAtMs);
    expect(alarms[0].minimumDoseIntervalMinutes).toBe(360);
    expect(alarms[0].remainingDoses).toBe(8);
    expect(alarms[0].doseFollowUp?.dueAtMs).toBe(alarms[0].triggerAtMs + 30 * 60_000);

    const origWin = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const postMessage = vi.fn();
    const triggerNativeAlarmEx = vi.fn();
    Object.defineProperty(globalThis, 'window', {
      value: Object.assign(new EventTarget(), {
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        chrome: { webview: { postMessage } },
        DayRhythmNative: { triggerNativeAlarmEx },
      }),
      configurable: true,
      writable: true,
    });
    try {
      presentAudioAlert({
        item: {
          id: 'occ_med', occurrenceKey: 'occ_med', emoji: '💊', title: 'فيتامين د', sourceLabel: 'العلاجات',
          time12h: '8:00 م', category: 'medication', createdAtMs: tTake, durationMs: 60_000,
          medicationId: 'med_1', medicationDoseTime24: '20:00',
          earliestSafeDoseAtMs: alarms[0].earliestSafeDoseAtMs,
          minimumDoseIntervalMinutes: 360,
          remainingDoses: 8,
          doseFollowUp: alarms[0].doseFollowUp,
        },
        sanctuary: { type: 'none', labelAr: '', vibrateOnly: false },
        repeatCount: 1,
        lifeProfile: DEFAULT_LIFE_PROFILE,
        firebaseUser: null,
        authUser: null,
        effectiveUid: '',
        clientIdRef: { current: 'c1' },
        setActiveAudioAlert: vi.fn(),
        setPersistentAlert: vi.fn(),
        emitCrossDeviceSync: vi.fn(),
        showToast: vi.fn(),
      });
      const androidJson = JSON.parse(String(triggerNativeAlarmEx.mock.calls[0][0])) as Record<string, unknown>;
      const winJson = JSON.parse(String(postMessage.mock.calls[0][0])) as Record<string, unknown>;
      expect(androidJson).toMatchObject({ earliestSafeDoseAtMs: alarms[0].earliestSafeDoseAtMs, minimumDoseIntervalMinutes: 360, remainingDoses: 8 });
      expect(winJson).toMatchObject({ type: 'native-alert', earliestSafeDoseAtMs: alarms[0].earliestSafeDoseAtMs, minimumDoseIntervalMinutes: 360, remainingDoses: 8 });
    } finally {
      if (origWin) Object.defineProperty(globalThis, 'window', origWin);
      else Reflect.deleteProperty(globalThis, 'window');
    }
  });
});

afterEach(() => { vi.restoreAllMocks(); });
