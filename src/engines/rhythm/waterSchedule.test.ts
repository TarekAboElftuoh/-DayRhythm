import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { buildWaterAlarms } from '../../app/exactAlarms/medWaterAlarms';
import type { BuildExactAlarmsInput } from '../../app/exactAlarms/types';
import { DEFAULT_TRAVEL_STATE } from '../../utils/schemaMigration';
import { buildPrayerBlockedWindows, isMinuteInBlockedWindows } from '../hydration/prayerAwareScheduler';
import { computeScientificHydration, DEFAULT_LIFE_PROFILE } from './constants';
import { computeDailyRhythmPlan } from './dailyPlan';
import { buildDailyHydrationSlots } from './dailyHydration';
import { buildSystemBackgroundBlocks } from './timelineSystemBlocks';
import { isBlockingAnchor, isSystemBlockId } from './timelineTypes';
import { isDawnAnchorTitle } from '../../components/timeline/timeGridLayout';
import { isBackgroundTimelineItem } from '../../components/timeline/types';
import { resizeDayToTarget } from '../hydration/hydrationDays';

const prayerIds: PrayerTimeItem['id'][] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const prayersAt = (times: Record<PrayerTimeItem['id'], number>): PrayerTimeItem[] =>
  prayerIds.map((id) => ({
    id, nameAr: id, nameEn: id, emojiPair: '', adhanMinutes: times[id],
    alarmMinutes: times[id], isObligatory: id !== 'sunrise',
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
  it('pins the wake cup and front-loads the rest with a 150-minute bedtime cutoff', () => {
    const wakeMin = 360;
    const bedtimeMin = 1320;
    const slots = buildDailyHydrationSlots({
      isFastingToday: false, activeTargetCups: 9, fajr: 330, maghrib: 1080, wakeMin, bedtimeMin,
      sleepWindows: [{ startMin: wakeMin + 5, endMin: wakeMin + 9 }],
    });
    const [first, second, ...rest] = slots;
    expect(slots).toHaveLength(9);
    expect(first).toMatchObject({
      cupIndex: 1, timeMinutes: wakeMin + 10, kind: 'wake_electrolyte', windowAr: 'عند الاستيقاظ',
      noteAr: 'تعويض سوائل النوم · ماء + إلكترولايت اختياري',
    });
    expect(second.timeMinutes - first.timeMinutes).toBeGreaterThanOrEqual(25);
    const remaining = [second, ...rest];
    const midAfternoon = wakeMin + (bedtimeMin - 150 - wakeMin) * 0.375;
    expect(remaining.filter((slot) => slot.timeMinutes <= midAfternoon)).toHaveLength(5);
    expect(remaining.every((slot) => slot.kind === 'standard' && slot.timeMinutes <= bedtimeMin - 150)).toBe(true);
  });

  it('paces Suhoor and the water after Iftar', () => {
    const wakeMin = 225;
    const fajr = 270;
    const maghrib = 1080;
    const bedtimeMin = 1360;
    const slots = buildDailyHydrationSlots({
      isFastingToday: true, activeTargetCups: 7, wakeMin, fajr, maghrib, bedtimeMin,
      prayerBlockedWindows: [{ prayerId: 'maghrib', startMin: maghrib - 3, endMin: maghrib + 20 }],
    });
    const [first, second, iftar, ...evening] = slots;
    expect(slots).toHaveLength(7);
    expect(first).toMatchObject({
      cupIndex: 1, kind: 'wake_electrolyte', windowAr: 'السحور', timeMinutes: wakeMin + 5,
      noteAr: 'كوب الاستيقاظ · تعويض سوائل النوم (ماء + إلكترولايت خفيف)',
    });
    expect(second).toMatchObject({ cupIndex: 2, kind: 'standard', windowAr: 'السحور' });
    expect(second.timeMinutes - first.timeMinutes).toBeGreaterThanOrEqual(25);
    expect(second.timeMinutes).toBeLessThanOrEqual(fajr - 10);
    expect(iftar).toMatchObject({ cupIndex: 3, windowAr: 'عند الإفطار', timeMinutes: maghrib, silent: true });
    const preceding = [iftar, ...evening];
    evening.forEach((cup, index) => {
      const gap = cup.timeMinutes - preceding[index].timeMinutes;
      expect(gap).toBeGreaterThanOrEqual(25);
    });
    expect(evening[3].timeMinutes).toBeLessThanOrEqual(bedtimeMin - 120);
  });

  it('uses 5-minute steps, ends by 11:55 PM and skips sleep, nap and prayers', () => {
    for (const { prayers, profile, plan } of cases) {
      const blocked = buildPrayerBlockedWindows(prayers, profile, 2);
      expect(plan.hydrationSlots).toHaveLength(plan.activeTargetCups);
      const minGap = 5 * Math.ceil(60 * profile.cupSizeMl / 800 / 5);
      for (const [index, slot] of plan.hydrationSlots.entries()) {
        const t = slot.timeMinutes;
        if (index > 0) expect(t - plan.hydrationSlots[index - 1].timeMinutes).toBeGreaterThanOrEqual(minGap);
        if (!slot.silent) expect(t % 5).toBe(0);
        expect(t).toBeLessThanOrEqual(23 * 60 + 55);
        expect(asleep(plan, t)).toBe(false);
        if (!slot.silent) expect(isMinuteInBlockedWindows(t, blocked)).toBe(false);
      }
    }
  });

  it('puts the silent Iftar cup at exact Maghrib and preserves water alarm IDs', () => {
    for (const { plan, profile, prayers } of cases.filter((c) => c.plan.isFastingToday)) {
      const iftar = plan.hydrationSlots.find((s) => s.windowAr === 'عند الإفطار')!;
      expect(iftar.timeMinutes).toBe(plan.maghribMin);
      expect(iftar.silent).toBe(true);
      const hydrationToday = { dateKey: '2026-01-06', labelAr: '', cupsLogged: 0, targetCups: plan.activeTargetCups, slots: [] };
      const input: BuildExactAlarmsInput = {
        activeTimeZone: 'UTC', todayCairoIso: '2026-01-06', lifeProfile: profile, dailyRhythmPlan: plan,
        quietMode: 'normal', quietUntilTs: null, adhanOverrideSilent: false, sanctuaryOverrideUntilMs: 0,
        lowEnergyActive: false, includePrayerAnchors: false, prayers,
        sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS, sunlightSessions: [], travelState: DEFAULT_TRAVEL_STATE,
        waterRemindersEnabled: true, targetCups: plan.activeTargetCups,
        hydrationToday,
        medications: [], liveBlocks: [], googleTasks: [],
      };
      const context = { nowMs: 0, todayW: 2, snoozeMinutes: 5, msForMinuteToday: (m: number) => (m + 1) * 60_000, isSilencedAt: () => false };
      const alarms = buildWaterAlarms(input, context);
      expect(alarms).toHaveLength(plan.hydrationSlots.length - 1);
      expect(alarms.map((alarm) => alarm.id)).toEqual(plan.hydrationSlots.filter((slot) => !slot.silent)
        .map((slot) => `water_2026-01-06_${slot.cupIndex}`));
      const first = plan.hydrationSlots[0];
      expect(buildSystemBackgroundBlocks([], plan, [], [], null)).toContainEqual(expect.objectContaining({
        id: 'water_cup_1', titleAr: 'كوب الاستيقاظ #1', emoji: '💧', startMin: first.timeMinutes,
      }));
      expect(alarms[0]).toMatchObject({
        kind: 'water',
        occurrenceKey: `water_1_2026-01-06_${first.timeMinutes}`,
        title: '⚡💧 كوب الاستيقاظ #1',
        body: 'تعويض سوائل النوم قبل الصيام (ماء + إلكترولايت خفيف)',
      });
      const logged = buildWaterAlarms({ ...input, hydrationToday: { ...hydrationToday, slots: [true], cupsLogged: 1 } }, context);
      expect(logged.map((alarm) => alarm.id)).toEqual(alarms.slice(1).map((alarm) => alarm.id));
    }
  });

  it('keeps Suhoor as the only window when Maghrib falls after 11:55 PM', () => {
    const maghrib = 23 * 60 + 59;
    const slots = buildDailyHydrationSlots({
      isFastingToday: true, activeTargetCups: 1, fajr: 330, maghrib, bedtimeMin: 60,
    });
    expect(slots).toEqual([expect.objectContaining({ timeMinutes: 290, windowAr: 'السحور', kind: 'wake_electrolyte' })]);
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

  it('uses the explicit 12-cup target and reports any scheduling deficit', () => {
    expect(computeScientificHydration(DEFAULT_LIFE_PROFILE, false).activeTargetCups).toBe(9);
    const withExplicit = { ...DEFAULT_LIFE_PROFILE, dailyWaterTargetMl: 3000, cupSizeMl: 250 };
    for (const fastingOverride of ['normal', 'fasting'] as const) {
      const plan = computeDailyRhythmPlan(withExplicit, WINTER, {
        todayWeekday: 2,
        tomorrowWeekday: 3,
        fastingOverride,
        heatBonusMl: 500,
      });
      expect(plan.activeTargetCups + (plan.hydrationCapDeficitCups ?? 0)).toBe(12);
      expect(plan.hydrationSlots).toHaveLength(plan.activeTargetCups);
      expect(plan.activeTargetMl).toBe(plan.activeTargetCups * 250);
      if (fastingOverride === 'fasting') {
        expect(plan.hydrationCapDeficitCups).toBeGreaterThan(0);
        const iftar = plan.hydrationSlots.find((s) => s.windowAr === 'عند الإفطار');
        expect(iftar?.silent).toBe(true);
      } else expect(plan.hydrationCapDeficitCups).toBeUndefined();
    }
  });

  it('keeps logged cups intact when the daily goal is reduced', () => {
    const day = {
      dateKey: '2026-12-06',
      labelAr: 'اليوم',
      cupsLogged: 11,
      targetCups: 12,
      slots: Array.from({ length: 12 }, (_, i) => i < 11),
      slotOpIds: Array.from({ length: 12 }, (_, i) => (i < 11 ? `cup_${i}` : '')),
    };
    const resized = resizeDayToTarget(day, 9);
    expect(resized.targetCups).toBe(9);
    expect(resized.cupsLogged).toBe(11);
    expect(resized.slots).toHaveLength(11);
    expect(resized.slots.every(Boolean)).toBe(true);
  });

  it('treats wake-up water cup (water_cup_1) identically to other water cups as a hidden system item', () => {
    const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, WINTER, {
      todayWeekday: 2,
      tomorrowWeekday: 3,
      fastingOverride: 'normal',
    });
    const waterBlocks = buildSystemBackgroundBlocks([], plan, [], [], null).filter((b) => b.id.startsWith('water_cup_'));
    const [cup1, cup2] = waterBlocks;
    expect(cup1).toMatchObject({ id: 'water_cup_1', kind: 'system', titleAr: 'كوب الاستيقاظ #1', emoji: '💧' });
    expect(cup2).toMatchObject({ id: 'water_cup_2', kind: 'system' });
    for (const cup of [cup1, cup2]) {
      expect(isBlockingAnchor(cup)).toBe(false);
      expect(isSystemBlockId(cup.id)).toBe(true);
      expect(isDawnAnchorTitle(cup.titleAr)).toBe(false);
      expect(isBackgroundTimelineItem({
        id: cup.id, kind: 'event', sourceId: cup.id, title: cup.titleAr, emoji: '',
        startMin: cup.startMin, endMin: cup.endMin, durationMin: 0, completed: false, energyCategory: 'light',
      })).toBe(true);
    }
    expect(isDawnAnchorTitle('الاستيقاظ')).toBe(true);
    expect(isDawnAnchorTitle('السحور')).toBe(true);
  });
});
