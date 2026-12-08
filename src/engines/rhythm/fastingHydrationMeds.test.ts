import { describe, it, expect } from 'vitest';
import {
  checkSmartScheduleConflict,
  computeDailyRhythmPlan,
  isFastingDay,
  resolveMedicationDosesForDay,
  buildMedicationAlarmEntries,
  DEFAULT_LIFE_PROFILE,
  DOSE_COLLISION_NOTE_AR,
} from '../lifeRhythmEngine';
import { buildMedDayContext } from './medDayContext';
import { buildSystemBackgroundBlocks } from './timelineSystemBlocks';
import { applyDose } from '../../hooks/medications/doseMath';
import { DailyRhythmPlan, DynamicHabit, MedicationItem, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';


describe('Unified Fasting Detection, Hydration Decoupling & Smart Medication Shifting', () => {
  const samplePrayers: PrayerTimeItem[] = [
    { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🌅', adhanMinutes: 4 * 60 + 30, alarmMinutes: 4 * 60 + 27, isObligatory: true },
    { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '☀️', adhanMinutes: 6 * 60, alarmMinutes: 6 * 60, isObligatory: false },
    { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '🕌', adhanMinutes: 12 * 60, alarmMinutes: 11 * 60 + 57, isObligatory: true },
    { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🌤️', adhanMinutes: 15 * 60 + 15, alarmMinutes: 15 * 60 + 12, isObligatory: true },
    { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🌇', adhanMinutes: 18 * 60, alarmMinutes: 17 * 60 + 57, isObligatory: true },
    { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🌙', adhanMinutes: 19 * 60 + 30, alarmMinutes: 19 * 60 + 27, isObligatory: true },
  ];

  it('detects custom Saturday, Mon/Thu, White Days, Ramadan, and one-off toggles uniformly', () => {
    // 1. Custom weekday: Saturday (6)
    expect(isFastingDay({ weekday: 6, fastingDays: [6] })).toBe(true);
    expect(isFastingDay({ weekday: 0, fastingDays: [6] })).toBe(false);

    // 2. Mon/Thu (1, 4)
    expect(isFastingDay({ weekday: 1, fastingDays: [1, 4] })).toBe(true);
    expect(isFastingDay({ weekday: 4, fastingDays: [1, 4] })).toBe(true);

    // 3. Ramadan (2026-02-20 = 3 Ramadan 1447 AH)
    expect(
      isFastingDay({ weekday: 5, fastingDays: [], dateIso: '2026-02-20', timeZone: 'Africa/Cairo' })
    ).toBe(true);

    // 4. One-off fasting toggles override auto detection
    expect(
      isFastingDay({ weekday: 2, fastingDays: [], fastingOverride: 'fasting' })
    ).toBe(true);
    expect(
      isFastingDay({ weekday: 6, fastingDays: [6], fastingOverride: 'normal' })
    ).toBe(false);

    // Unified across computeDailyRhythmPlan (hydration + Suhoor) for Saturday & tomorrow=Saturday
    const friBeforeSat = computeDailyRhythmPlan(
      { ...DEFAULT_LIFE_PROFILE, fastingDays: [6] },
      samplePrayers,
      { todayWeekday: 5, tomorrowWeekday: 6 }
    );
    expect(friBeforeSat.isFastingToday).toBe(false);
    expect(friBeforeSat.isFastingTomorrow).toBe(true);
    expect(friBeforeSat.suhoorStartMin).toBe(4 * 60 + 30 - DEFAULT_LIFE_PROFILE.suhoorLeadMinutes);

    const satPlan = computeDailyRhythmPlan(
      { ...DEFAULT_LIFE_PROFILE, fastingDays: [6] },
      samplePrayers,
      { todayWeekday: 6, tomorrowWeekday: 0 }
    );
    expect(satPlan.isFastingToday).toBe(true);
    expect(satPlan.isFastingTomorrow).toBe(false);

    // Conflict check also honors Ramadan / one-off fasting even when fastingDays is empty
    const conflictOnOneOffFast = checkSmartScheduleConflict({
      time24: '10:00',
      isOralMedication: true,
      prayers: samplePrayers,
      plan: computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, samplePrayers, {
        todayWeekday: 2,
        tomorrowWeekday: 3,
        fastingOverride: 'fasting',
      }),
      profile: DEFAULT_LIFE_PROFILE,
      occupiedBlocks: [],
    });
    expect(conflictOnOneOffFast.hasConflict).toBe(true);
    expect(conflictOnOneOffFast.warnings.some((w) => w.includes('الصيام'))).toBe(true);
  });

  it('suppresses all hydration slots between Fajr and Maghrib and redistributes to Maghrib-Fajr on any fasting day', () => {
    const fajrMin = 4 * 60 + 30;
    const maghribMin = 18 * 60;

    const plans = [
      // Saturday custom fast + tight 10-min suhoor lead edge case
      computeDailyRhythmPlan(
        { ...DEFAULT_LIFE_PROFILE, fastingDays: [6], suhoorLeadMinutes: 10 },
        samplePrayers,
        { todayWeekday: 6, tomorrowWeekday: 0 }
      ),
      // Ramadan
      computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, samplePrayers, {
        todayWeekday: 5,
        tomorrowWeekday: 6,
        todayIso: '2026-02-20',
        timeZone: 'Africa/Cairo',
      }),
      // One-off toggle
      computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, samplePrayers, {
        todayWeekday: 2,
        tomorrowWeekday: 3,
        fastingOverride: 'fasting',
      }),
    ];

    for (const plan of plans) {
      expect(plan.isFastingToday).toBe(true);
      expect(plan.hydrationSlots.length).toBeGreaterThanOrEqual(3);
      for (const slot of plan.hydrationSlots) {
        const insideFast = slot.timeMinutes >= fajrMin && slot.timeMinutes < maghribMin;
        expect(insideFast).toBe(false);
      }
      expect(plan.hydrationSlots[0]).toMatchObject({ cupIndex: 1, windowAr: 'السحور', kind: 'wake_electrolyte' });
      expect(plan.hydrationSlots.some((s) => s.windowAr === 'عند الإفطار')).toBe(true);
    }
  });

  it('applies all medication fastingPolicy behaviors without mutating saved recurring times', () => {
    const fajrMin = 4 * 60 + 30; // 04:30 -> Fajr - 15m = 04:15
    const maghribMin = 18 * 60; // 18:00 -> Maghrib + 15m = 18:15

    const baseMed: MedicationItem = {
      id: 'med_1',
      name: 'فيتامين د',
      time24: '08:00',
      times24: ['08:00', '15:00', '21:00'],
      doseNote: 'مع وجبة',
      takenDateKey: '',
      calendarEventId: '',
    };

    // 1. auto-nearest (default): 08:00 -> 04:15, 15:00 -> 18:15, 21:00 -> 21:00
    const autoRes = resolveMedicationDosesForDay(baseMed, {
      isFastingToday: true,
      fajrMin,
      maghribMin,
    });
    expect(autoRes.doses.map((d) => d.effectiveTime24)).toEqual(['04:15', '18:15', '21:00']);
    expect(autoRes.doses.map((d) => d.wasShifted)).toEqual([true, true, false]);
    // Original recurring times must remain untouched
    expect(baseMed.time24).toBe('08:00');
    expect(baseMed.times24).toEqual(['08:00', '15:00', '21:00']);

    // 2. before-fajr: all daytime doses -> 04:15
    const beforeFajrRes = resolveMedicationDosesForDay(
      { ...baseMed, fastingPolicy: 'before-fajr' },
      { isFastingToday: true, fajrMin, maghribMin }
    );
    expect(beforeFajrRes.doses.map((d) => d.effectiveTime24)).toEqual(['04:15', '04:15', '21:00']);

    // 3. after-maghrib: all daytime doses -> 18:15
    const afterMaghribRes = resolveMedicationDosesForDay(
      { ...baseMed, fastingPolicy: 'after-maghrib' },
      { isFastingToday: true, fajrMin, maghribMin }
    );
    expect(afterMaghribRes.doses.map((d) => d.effectiveTime24)).toEqual(['18:15', '18:15', '21:00']);

    // 4. skip: omits daytime doses, keeps 21:00
    const skipRes = resolveMedicationDosesForDay(
      { ...baseMed, fastingPolicy: 'skip' },
      { isFastingToday: true, fajrMin, maghribMin }
    );
    expect(skipRes.skippedCount).toBe(2);
    expect(skipRes.doses.map((d) => d.effectiveTime24)).toEqual(['21:00']);

    // 5. unchanged: keeps all original times
    const unchangedRes = resolveMedicationDosesForDay(
      { ...baseMed, fastingPolicy: 'unchanged' },
      { isFastingToday: true, fajrMin, maghribMin }
    );
    expect(unchangedRes.doses.map((d) => d.effectiveTime24)).toEqual(['08:00', '15:00', '21:00']);
    expect(unchangedRes.doses.every((d) => !d.wasShifted)).toBe(true);

    // 6. Normal (non-fasting) day keeps all times unchanged regardless of policy
    const normalRes = resolveMedicationDosesForDay(
      { ...baseMed, fastingPolicy: 'skip' },
      { isFastingToday: false, fajrMin, maghribMin }
    );
    expect(normalRes.doses.map((d) => d.effectiveTime24)).toEqual(['08:00', '15:00', '21:00']);
  });

  it('reflects shifted and skipped medication doses in Android alarm payloads for fasting day only', () => {
    const fajrMin = 4 * 60 + 30;
    const maghribMin = 18 * 60;
    const meds: MedicationItem[] = [
      {
        id: 'med_morning',
        name: 'أوميجا 3',
        time24: '08:00',
        times24: ['08:00'],
        fastingPolicy: 'auto-nearest',
        doseNote: '',
        takenDateKey: '',
        calendarEventId: '',
      },
      {
        id: 'med_skip',
        name: 'مكمل نهاري',
        time24: '13:00',
        times24: ['13:00'],
        fastingPolicy: 'skip',
        doseNote: '',
        takenDateKey: '',
        calendarEventId: '',
      },
    ];

    const baseMs = Date.UTC(2026, 10, 28, 0, 0, 0);
    const common = {
      medications: meds,
      todayIso: '2026-11-28',
      todayWeekday: 6,
      fajrMin,
      maghribMin,
      nowMs: baseMs,
      snoozeMinutes: 5,
      msForMinuteToday: (min: number) => baseMs + min * 60_000,
      isSilencedAt: () => false,
    };

    const fastingAlarms = buildMedicationAlarmEntries({ ...common, isFastingToday: true });
    expect(fastingAlarms).toHaveLength(1);
    expect(fastingAlarms[0].id).toBe('med_2026-11-28_med_morning_04:15');
    expect(fastingAlarms[0].triggerAtMs).toBe(baseMs + (4 * 60 + 15) * 60_000);

    const normalAlarms = buildMedicationAlarmEntries({ ...common, isFastingToday: false });
    expect(normalAlarms).toHaveLength(2);
    expect(normalAlarms.map((a) => a.id)).toEqual([
      'med_2026-11-28_med_morning_08:00',
      'med_2026-11-28_med_skip_13:00',
    ]);
  });

  const fastPlan = { dayStartMin: 3 * 60, todaySuhoorStartMin: 3 * 60, bedtimeMin: 22 * 60, wakeMin: 5 * 60, isFastingToday: true, hydrationSlots: [] } as unknown as DailyRhythmPlan;
  const dayCtx = (plan = fastPlan, profile = DEFAULT_LIFE_PROFILE) =>
    buildMedDayContext({ dateIso: '2026-11-28', prayers: samplePrayers, plan, profile });
  const twoDoseMed: MedicationItem = {
    id: 'm2', name: 'مضاد', time24: '08:00', times24: ['08:00', '09:00', '21:00'], fastingPolicy: 'before-fajr',
    doseNote: '', takenDateKey: '', calendarEventId: '',
  };

  it('iftar is 5 min after the Maghrib prayer window, and no prayer setting is changed', () => {
    const before = JSON.stringify([samplePrayers, DEFAULT_LIFE_PROFILE.prayerDurations]);
    for (const maghrib of [20, 30]) {
      const ctx = dayCtx(fastPlan, { ...DEFAULT_LIFE_PROFILE, prayerDurations: { fajr: 40, dhuhr: 20, asr: 20, maghrib, isha: 20, jumuah: 50 } });
      expect(ctx.iftarMin).toBe(18 * 60 + maghrib + 5);
      const res = resolveMedicationDosesForDay({ ...twoDoseMed, fastingPolicy: 'after-maghrib' }, ctx);
      expect(res.doses[0].effectiveMin).toBe(18 * 60 + maghrib + 5);
    }
    expect(JSON.stringify([samplePrayers, DEFAULT_LIFE_PROFILE.prayerDurations])).toBe(before);
  });

  it('suhoor stays before the pre-adhan buffer and after waking', () => {
    const fajr = 4 * 60 + 30;
    expect(dayCtx().suhoorMin).toBe(fajr - 15);
    expect(dayCtx(fastPlan, { ...DEFAULT_LIFE_PROFILE, adhanLeadMinutes: 20 }).suhoorMin).toBe(fajr - 25);
    expect(dayCtx({ ...fastPlan, dayStartMin: fajr - 12, todaySuhoorStartMin: fajr - 12 }).suhoorMin).toBe(fajr - 12);
  });

  it('keeps both shifted doses at one time, with unique alarms and one merged timeline row', () => {
    const ctx = dayCtx();
    const res = resolveMedicationDosesForDay(twoDoseMed, ctx);
    expect(res.doses.map((d) => [d.effectiveTime24, d.collides])).toEqual([['04:15', true], ['04:15', true], ['21:00', false]]);

    const alarmsOf = (med: MedicationItem) => buildMedicationAlarmEntries({
      ...ctx, medications: [med], todayIso: '2026-11-28', nowMs: 0, snoozeMinutes: 5,
      msForMinuteToday: (m) => 1_000_000 + m * 60_000, isSilencedAt: () => false,
    });
    const alarms = alarmsOf(twoDoseMed);
    expect(alarms).toHaveLength(3);
    expect(new Set(alarms.map((a) => a.id)).size).toBe(3);
    expect(new Set(alarms.map((a) => a.occurrenceKey)).size).toBe(3);
    expect(alarms[0].body).toContain(DOSE_COLLISION_NOTE_AR);
    expect(alarms[2].body).not.toContain(DOSE_COLLISION_NOTE_AR);

    // Logging one leaves the other ringing under the same id.
    const logged = applyDose(twoDoseMed, { dateIso: '2026-11-28', todayIso: '2026-11-28', doseKey: '08:00', action: 'take' });
    expect(alarmsOf(logged).map((a) => a.id)).toEqual(alarms.slice(1).map((a) => a.id));

    const rows = buildSystemBackgroundBlocks(samplePrayers, fastPlan, [], [logged], 6, [], { dateIso: '2026-11-28', profile: DEFAULT_LIFE_PROFILE })
      .filter((b) => b.med);
    expect(rows.map((b) => [b.id, b.med?.doses])).toEqual([
      ['med_m2_255', [{ key: '08:00', taken: true }, { key: '09:00', taken: false }]],
      ['med_m2_1260', [{ key: '21:00', taken: false }]],
    ]);
    expect(rows[0].subtitleAr).toContain(DOSE_COLLISION_NOTE_AR);
  });

  it('logging a real 04:15 dose does not mark the dose shifted onto 04:15 as taken', () => {
    const med = { ...twoDoseMed, times24: ['04:15', '08:00'] };
    const logged = applyDose(med, { dateIso: '2026-11-28', todayIso: '2026-11-28', doseKey: '04:15', action: 'take' });
    const [row] = buildSystemBackgroundBlocks(samplePrayers, fastPlan, [], [logged], 6, [], { dateIso: '2026-11-28' }).filter((b) => b.med);
    expect(row.med?.doses).toEqual([{ key: '04:15', taken: true }, { key: '08:00', taken: false }]);
  });
});
