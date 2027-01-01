/** "Before sleep" doses that follow a bedtime around and after midnight, on Android and the web. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SetStateAction } from 'react';
import { buildMedAlarms } from '../../../app/exactAlarms/medWaterAlarms';
import { checkMedicationReminders } from '../../../app/reminderCheckers/hydrationMedCheckers';
import { input } from '../../../app/exactAlarmTestFixtures';
import { useMedicationDoseActions } from '../../../hooks/medications/doseActions';
import { planDoseProposal } from '../../../hooks/medications/planDose';
import { buildMedRowModel } from '../../../components/dashboard/medCardModel';
import { selectNextDoses } from '../../rhythm/medCardSelectors';
import { buildMedDayContext, isDoseTakenOn, medDateFromAlert } from '../../rhythm/medDayContext';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { forgetEvenings } from '../../rhythm/eveningBedtime';
import { addDaysIso } from '../../hydration/hydrationDays';
import type { LifeProfile, MedicationItem } from '../../../types/dayrhythm';
import { dayOf, TZ } from '../simulation/fixtures.test-helpers';

vi.mock('react', async (orig) => ({ ...(await orig<object>()), useCallback: (fn: unknown) => fn, useRef: (v: unknown) => ({ current: v }) }));
vi.mock('../../../services/cloudStateService', () => ({ dismissActiveAlarmInCloud: vi.fn() }));

const shift = (workDays: number[]): Partial<LifeProfile> => ({ workEnabled: true, workStart24: '16:00', workEnd24: '00:30', workDays });
const EVERY = [0, 1, 2, 3, 4, 5, 6];
const MED = {
  id: 'm', name: 'm', time24: '00:45', times24: ['00:45'], doseAnchors: { '00:45': { ref: 'sleep', edge: 'before', offsetMin: 15 } },
  remainingDoses: 400, totalDoses: 400, takenDates: [], createdDate: '2026-01-01', doseNote: '', takenDateKey: '', calendarEventId: '',
} as unknown as MedicationItem;

beforeEach(() => {
  forgetEvenings();
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const alarmsAt = (med: MedicationItem, iso: string, nowMin: number, patch: Partial<LifeProfile>) => {
  const { plan, prayers, profile, weekday } = dayOf(iso, patch);
  const ms = (m: number) => zonedMinuteToEpochMs(iso, m, TZ);
  return buildMedAlarms({ ...input({ activeTimeZone: TZ, todayCairoIso: iso, dailyRhythmPlan: plan, prayers, lifeProfile: profile }), medications: [med] },
    { nowMs: ms(nowMin), todayW: weekday, snoozeMinutes: 5, msForMinuteToday: ms, isSilencedAt: () => false }, true);
};
const ctxOn = (iso: string, patch: Partial<LifeProfile>) => {
  const { plan, prayers, profile } = dayOf(iso, patch);
  return buildMedDayContext({ dateIso: iso, plan, prayers, profile });
};

describe('bedtime doses after midnight', () => {
  it.each([['every night late', EVERY], ['late three nights a week', [0, 1, 3]], ['never late', []]])(
    'Android, %s: one ring per evening for 60 days, about a day apart, the same after midnight', (_n, days) => {
      const patch = shift(days as number[]);
      let last = -Infinity;
      for (let d = 0; d < 60; d++) {
        const iso = addDaysIso('2026-03-25', d);
        const evening = alarmsAt(MED, iso, 720, patch);
        expect(evening, iso).toHaveLength(1);
        expect(medDateFromAlert(evening[0]), iso).toBe(iso);
        const at = evening[0].triggerAtMs;
        expect((at - last) / 3_600_000, iso).toBeGreaterThan(18);
        if (d) expect((at - last) / 3_600_000, iso).toBeLessThan(30);
        last = at;
        // Warm app on even days, a cold start on odd ones.
        if (d % 2) forgetEvenings();
        // Rebuilt just after midnight: a dose still ahead keeps its identity, and only one exists before the next evening.
        const next = addDaysIso(iso, 1);
        const midnight = zonedMinuteToEpochMs(next, 1, TZ);
        const night = alarmsAt(MED, next, 1, patch).filter((a) => a.triggerAtMs < midnight + 12 * 3_600_000);
        expect(night.map((a) => [a.id, a.occurrenceKey, a.triggerAtMs]), iso)
          .toEqual(at > midnight ? [[evening[0].id, evening[0].occurrenceKey, at]] : []);
      }
    }, 20_000);

  it('the web rings at the same minutes as Android through changing nights', () => {
    const patch = shift([0, 1, 3]);
    const fired = { current: new Set<string>() };
    const web: string[] = [];
    const native: string[] = [];
    for (let d = 0; d < 21; d++) {
      const iso = addDaysIso('2026-05-03', d);
      const { plan, prayers, profile } = dayOf(iso, patch);
      vi.useFakeTimers({ toFake: ['Date'], now: zonedMinuteToEpochMs(iso, 720, TZ) });
      for (let min = 0; min < 1440; min++) checkMedicationReminders({
        medications: [MED], prayers, dailyRhythmPlan: plan, lifeProfile: profile, travelState: { active: false }, activeTimeZone: TZ,
        firedReminderKeysRef: fired, triggerTaskAlert: (_e: string, _c: string, o: { occurrenceKey: string }) => {
          if (!o.occurrenceKey.endsWith('__followup')) web.push(`${o.occurrenceKey} ${zonedMinuteToEpochMs(iso, min, TZ)}`);
          return true;
        },
      } as never, { todayIso: iso, canFireScheduled: (_k: string, at: number) => at === min } as never);
      native.push(...alarmsAt(MED, iso, 720, patch).map((a) => `${a.occurrenceKey} ${a.triggerAtMs}`));
      vi.useRealTimers();
    }
    const firstNight = zonedMinuteToEpochMs('2026-05-03', 720, TZ);
    const lastNight = zonedMinuteToEpochMs('2026-05-24', 0, TZ);
    const inside = (k: string) => Number(k.split(' ')[1]) > firstNight && Number(k.split(' ')[1]) < lastNight;
    expect(web.filter(inside)).toEqual(native.filter(inside));
    expect(web.length).toBeGreaterThan(18);
  }, 20_000);

  it('a tap after midnight logs last night, shows on the card, undoes, and leaves tonight ringing', () => {
    const patch = shift(EVERY);
    const iso = '2026-06-10';
    const yesterday = '2026-06-09';
    let list = [MED];
    vi.useFakeTimers({ toFake: ['Date'], now: zonedMinuteToEpochMs(iso, 50, TZ) });
    const actions = () => useMedicationDoseActions({
      activeTimeZone: TZ, medications: list, persistAndSyncMedications: () => {}, getEffectiveUid: () => '', clientIdRef: { current: 'c' },
      setMedications: (u: SetStateAction<MedicationItem[]>) => { list = typeof u === 'function' ? u(list) : u; },
      getMedDayContext: (d) => ctxOn(d, patch), onMedicationConfirmedAlertCleanup: () => {}, triggerHapticWaveform: () => {}, showToast: () => {},
    });
    const chip = (nowMin: number) => buildMedRowModel({
      med: list[0], nowMin, fallbackCtx: ctxOn(iso, patch), days: [{ dateIso: iso, shortAr: 'x', isToday: true, ctx: ctxOn(iso, patch) }],
    });
    expect(selectNextDoses(list, ctxOn(iso, patch), 50)[0]).toMatchObject({ dateIso: yesterday });
    expect(chip(50).badgeState).toBe('due');
    actions().handleToggleMedication('m', '00:45');
    expect([isDoseTakenOn(list[0], yesterday), isDoseTakenOn(list[0], iso)]).toEqual([true, false]);
    expect(chip(55)).toMatchObject({ takenToday: true, badgeState: 'taken' });
    expect(chip(55).todayDoses[0].taken).toBe(true);
    expect(selectNextDoses(list, ctxOn(iso, patch), 55)).toEqual([]);
    expect(alarmsAt(list[0], iso, 55, patch)).toHaveLength(1);
    // By day the chip means tonight again.
    expect(chip(900).todayDoses[0].taken).toBe(false);
    vi.setSystemTime(zonedMinuteToEpochMs(iso, 56, TZ));
    actions().handleToggleMedication('m', '00:45');
    expect(isDoseTakenOn(list[0], yesterday)).toBe(false);
    vi.setSystemTime(zonedMinuteToEpochMs(iso, 900, TZ));
    actions().handleToggleMedication('m', '00:45');
    expect([isDoseTakenOn(list[0], yesterday), isDoseTakenOn(list[0], iso)]).toEqual([false, true]);
  });

  it('the assistant marks last night’s dose after midnight, and today’s morning dose stays today', () => {
    const patch = shift(EVERY);
    const two = { ...MED, times24: ['08:00', '00:45'], time24: '08:00' } as MedicationItem;
    const at = (min: number) => new Date(zonedMinuteToEpochMs('2026-06-10', min, TZ));
    const mark = (min: number, fields = {}) => planDoseProposal(two, { operation: 'mark_taken', name: 'm', ...fields } as never,
      '2026-06-10', at(min), TZ, (d) => ctxOn(d, patch)).updated.doseLog ?? {};
    expect(Object.keys(mark(50))).toEqual(['2026-06-09']);
    expect(Object.keys(mark(50, { time24: '08:00' }))).toEqual(['2026-06-10']);
    expect(mark(490)).toMatchObject({ '2026-06-10': ['08:00'] });
  });
});
