import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { buildWaterAlarms } from '../../app/exactAlarms/medWaterAlarms';
import { buildPrayerBlockedWindows, isMinuteInBlockedWindows } from '../hydration/prayerAwareScheduler';
import { computeScientificHydration, DEFAULT_LIFE_PROFILE } from './constants';
import { computeDailyRhythmPlan } from './dailyPlan';

const prayersAt = (times: Record<string, number>): PrayerTimeItem[] =>
  Object.entries(times).map(([id, adhanMinutes]) => ({
    id: id as PrayerTimeItem['id'], nameAr: id, nameEn: id, emojiPair: '', adhanMinutes,
    alarmMinutes: adhanMinutes, isObligatory: id !== 'sunrise',
  }));

// Deliberately off the 5-minute grid.
const WINTER = prayersAt({ fajr: 318, sunrise: 408, dhuhr: 718, asr: 893, maghrib: 1031, isha: 1117 });
const SUMMER = prayersAt({ fajr: 248, sunrise: 352, dhuhr: 777, asr: 992, maghrib: 1197, isha: 1293 });

const cases = [WINTER, SUMMER].flatMap((prayers) =>
  (['normal', 'fasting'] as const).flatMap((fastingOverride) =>
    [100, 250, 1000].flatMap((cupSizeMl) =>
      [180, 450].map((sleepTargetMinutes) => {
        const profile: LifeProfile = { ...DEFAULT_LIFE_PROFILE, cupSizeMl, sleepTargetMinutes };
        const plan = computeDailyRhythmPlan(profile, prayers, { todayWeekday: 2, tomorrowWeekday: 3, fastingOverride });
        return { prayers, profile, plan };
      })
    )
  )
);

const asleep = (plan: DailyRhythmPlan, m: number) => {
  const bed = plan.bedtimeMin < 720 ? plan.bedtimeMin + 1440 : plan.bedtimeMin;
  const napping = (start: number | null, dur: number) => start !== null && m >= start && m < start + dur;
  return (
    m < plan.dayStartMin ||
    m >= bed ||
    napping(plan.qailulahStartMin, plan.qailulahDurationMin) ||
    napping(plan.postFajrStartMin ?? null, plan.postFajrDurationMin ?? 0)
  );
};

describe('water schedule', () => {
  it('uses 5-minute steps, ends by 11:55 PM and skips sleep, nap and prayers', () => {
    for (const { prayers, profile, plan } of cases) {
      const blocked = buildPrayerBlockedWindows(prayers, profile, 2);
      expect(plan.hydrationSlots).toHaveLength(plan.activeTargetCups);
      for (const slot of plan.hydrationSlots) {
        const t = slot.timeMinutes;
        expect(t % 5).toBe(0);
        expect(t).toBeLessThanOrEqual(23 * 60 + 55);
        expect(asleep(plan, t)).toBe(false);
        if (!slot.silent) expect(isMinuteInBlockedWindows(t, blocked)).toBe(false);
      }
    }
  });

  it('puts the silent iftar cup within 5 minutes after Maghrib, never before', () => {
    for (const { plan } of cases.filter((c) => c.plan.isFastingToday)) {
      const iftar = plan.hydrationSlots.find((s) => s.windowAr === 'عند الإفطار')!;
      expect(iftar.timeMinutes).toBeGreaterThanOrEqual(plan.maghribMin);
      expect(iftar.timeMinutes - plan.maghribMin).toBeLessThan(5);
      expect(iftar.silent).toBe(true);
      const alarms = buildWaterAlarms(
        {
          waterRemindersEnabled: true, hydrationToday: { slots: [] }, travelState: { active: false },
          dailyRhythmPlan: plan, todayCairoIso: '2026-01-06',
        } as never,
        { nowMs: 0, todayW: 2, snoozeMinutes: 5, msForMinuteToday: (m) => (m + 1) * 60_000, isSilencedAt: () => false }
      );
      expect(alarms).toHaveLength(plan.hydrationSlots.length - 1);
    }
  });

  it('keeps 100 ml and 1000 ml cup targets within one cup of the formula', () => {
    // 70 kg, 177 cm: 2170 ml normal, 1562 ml fasting
    for (const cupSizeMl of [100, 1000]) {
      const profile = { ...DEFAULT_LIFE_PROFILE, cupSizeMl };
      for (const [fasting, formulaMl] of [[false, 2170], [true, 1562]] as const) {
        const { activeTargetMl } = computeScientificHydration(profile, fasting);
        expect(Math.abs(activeTargetMl - formulaMl)).toBeLessThanOrEqual(cupSizeMl);
      }
    }
  });

  it('reports the heat bonus actually applied', () => {
    expect(computeScientificHydration(DEFAULT_LIFE_PROFILE, false, 450).appliedHeatBonusMl).toBe(450);
    expect(computeScientificHydration(DEFAULT_LIFE_PROFILE, true, 450).appliedHeatBonusMl).toBe(158);
    expect(computeScientificHydration(DEFAULT_LIFE_PROFILE, true, 300).appliedHeatBonusMl).toBe(0);
  });
});
