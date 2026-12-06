import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit, PrayerTimeItem } from '../../types/dayrhythm';
import { formatMinutes12h, formatTime24To12h, parseIsoToTimeZoneInfo } from '../prayer/formatting';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { pushPastDawnBlocks, resolveSuhoorStartMin } from './dawnGuard';
import { computeFreeWindows } from './freeWindows';
import { buildHabitMovePatch, snapTo5 } from './habitMovePatch';
import { exactSlot, resolveResizeClamped } from './resizeClamp';
import { computeSeasonalSleepPlan } from './seasonalSleep';
import { buildDayAnchors } from './sleepSolver/buildDayAnchors';
import { solveNight, solveSleepDay } from './sleepSolver/solveSleepDay';
import { DEFAULT_SLEEP_RULES } from './sleepSolver/solverTypes';

const samplePrayers: PrayerTimeItem[] = [
  { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🕌 🌌', adhanMinutes: 280, alarmMinutes: 280, isObligatory: true },
  { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '🌅 ☀️', adhanMinutes: 365, alarmMinutes: 365, isObligatory: false },
  { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '🕌 ☀️', adhanMinutes: 720, alarmMinutes: 720, isObligatory: true },
  { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🕌 🌤️', adhanMinutes: 930, alarmMinutes: 930, isObligatory: true },
  { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🕌 🌆', adhanMinutes: 1090, alarmMinutes: 1090, isObligatory: true },
  { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🕌 🌃', adhanMinutes: 1170, alarmMinutes: 1170, isObligatory: true },
];

const basePlan: DailyRhythmPlan = {
  weekday: 1,
  isFastingToday: false,
  isFastingTomorrow: false,
  isRamadan: false,
  fastingReasonAr: '',
  heatBonusMl: 0,
  normalTargetMl: 2000,
  fastingMinTargetMl: 2000,
  activeTargetMl: 2000,
  normalTargetCups: 8,
  fastingTargetCups: 8,
  activeTargetCups: 8,
  cupSizeMl: 250,
  hydrationSlots: [],
  bedtimeMin: 1255,
  wakeMin: 265,
  dayStartMin: 265,
  sunriseMin: 365,
  maghribMin: 1090,
  suhoorStartMin: 235,
  coreNightSleepMin: 450,
  sleepMode: 'long_night',
  postFajrStartMin: null,
  postFajrEndMin: null,
  postFajrDurationMin: 0,
  qailulahStartMin: null,
  qailulahDurationMin: 0,
  totalSleepMin: 450,
  eveningStudyTrimMin: 0,
  sleepDebtMinutes: 0,
  nightlyRecoveryMin: 0,
  sleepDebtPlanAr: null,
  sleepAdviceAr: '',
  conflictWarningAr: null,
  autoAdaptationProposalAr: null,
  isWorkDayToday: false,
};

describe('12-hour formatting & 5-minute timeline precision', () => {
  it('formats 12-hour Arabic and English times with midnight/noon/wraparound', () => {
    expect(formatMinutes12h(0, 'ar')).toBe('12:00 ص');
    expect(formatMinutes12h(0, 'en')).toBe('12:00 AM');
    expect(formatMinutes12h(720, 'ar')).toBe('12:00 م');
    expect(formatMinutes12h(720, 'en')).toBe('12:00 PM');
    expect(formatMinutes12h(-15, 'ar')).toBe('11:45 م');
    expect(formatMinutes12h(1445, 'en')).toBe('12:05 AM');
    expect(formatTime24To12h('15:07', 'en')).toBe('03:07 PM');
    expect(formatTime24To12h('bad', 'ar')).toBe('bad');
  });

  it('parses ISO and all-day strings safely in target timezone', () => {
    expect(parseIsoToTimeZoneInfo('2026-04-10', 'Africa/Cairo')).toEqual({
      dateIso: '2026-04-10',
      minutesSinceMidnight: 9 * 60,
      isAllDay: true,
    });
    const parsed = parseIsoToTimeZoneInfo('2026-04-10T10:30:00Z', 'Africa/Cairo');
    expect(parsed.isAllDay).toBe(false);
    expect(parsed.dateIso).toBe('2026-04-10');
    expect(parsed.minutesSinceMidnight).toBe(12 * 60 + 30);
    expect(parseIsoToTimeZoneInfo('not-a-date', 'Africa/Cairo').isAllDay).toBe(false);
  });

  it('snaps drag intervals to 5 minutes while preserving exact 1-minute commits', () => {
    expect(snapTo5(62)).toBe(60);
    expect(snapTo5(63)).toBe(65);
    expect(snapTo5(1438)).toBe(0);
    expect(snapTo5(-3)).toBe(1435);
    expect(snapTo5(-2)).toBe(0);

    const locked = [{ start: 300, end: 360, title: 'blocked', kind: 'prayer' as const }];
    const clamped = resolveResizeClamped(240, 75, 30, locked, 5, 5);
    expect(clamped).toMatchObject({ durationMin: 60, skippedLocked: true });

    const habit: DynamicHabit = {
      id: 'h1',
      title: 'Test',
      cadence: 'daily',
      anchor: 'after-wake',
      durationMin: 15,
      status: 'active',
      completedDates: ['2026-04-10'],
    };
    const slot = exactSlot(
      { id: 'habit_h1', kind: 'habit', startMin: 500, durationMin: 15, habit },
      { startMin: 513, durationMin: 17, mode: 'move' }
    );
    expect(slot).toEqual({ startMin: 513, durationMin: 17, mode: 'move' });
    const patch = buildHabitMovePatch(habit, 'today', { ...slot, suggestedAnchor: 'after-wake' }, '2026-04-10', 100);
    expect(patch.dailyOverrides?.['2026-04-10']?.startMin).toBe(513);
    expect(patch.completedDates).toEqual([]);
  });
});

describe('sleep solver, dawn guard, and free windows invariants', () => {
  it('adds physiological sleep credit across the night, rest and nap', () => {
    const shortNight = computeSeasonalSleepPlan({
      fajrMin: 200,
      sunriseMin: 290,
      dhuhrMin: 760,
      asrMin: 980,
      maghribMin: 1170,
      ishaMin: 1290,
      isFasting: false,
      isRamadan: false,
      targetSleepMin: 450,
    });
    expect(shortNight.mode).toBe('short_night');
    expect(shortNight.totalSleepMin).toBe(
      shortNight.nightSleepMin + (shortNight.postFajrSleepMin ?? 0) + (shortNight.postDhuhrNapSleepMin ?? 0)
    );
    expect(shortNight.nightDurationMin).toBe(shortNight.nightSleepMin + 15);
    expect(shortNight.postDhuhrNapDurationMin).toBeGreaterThan(0);
    expect(shortNight.postDhuhrNapDurationMin).toBe((shortNight.postDhuhrNapSleepMin ?? 0) + 5);
  });

  it('adjusts solveNight for DST shift and Ramadan tarawih delay', () => {
    const eve = buildDayAnchors({
      prayers: samplePrayers,
      profile: DEFAULT_LIFE_PROFILE,
      dateIso: '2026-04-23',
      timeZone: 'Africa/Cairo',
      isFasting: true,
      isRamadan: true,
    });
    const morning = buildDayAnchors({
      prayers: samplePrayers,
      profile: DEFAULT_LIFE_PROFILE,
      dateIso: '2026-04-24',
      timeZone: 'Africa/Cairo',
      isFasting: true,
      isRamadan: true,
    });
    const plan = solveSleepDay(eve, morning, { ...DEFAULT_SLEEP_RULES, targetSleepMin: 450 });
    expect(plan.night.earliestBedtimeMin).toBe((1170 + DEFAULT_SLEEP_RULES.taraweehBedMin) % 1440);
    const noDstNight = solveNight(
      { ...eve, timeZone: 'Etc/GMT-2' },
      { ...morning, timeZone: 'Etc/GMT-2' },
      DEFAULT_SLEEP_RULES
    );
    expect(plan.night.dstShiftMin).toBe(60);
    expect(plan.night.availableNightMin).toBe(noDstNight.availableNightMin - 60);
  });

  it('pushes dawn blocks past Suhoor and Fajr window without touching afternoon slots', () => {
    const fastingPlan: DailyRhythmPlan = {
      ...basePlan,
      isFastingToday: true,
      postFajrStartMin: 325,
      postFajrDurationMin: 30,
    };
    expect(resolveSuhoorStartMin(fastingPlan, DEFAULT_LIFE_PROFILE, 280)).toBe(235);
    expect(pushPastDawnBlocks(240, 20, samplePrayers, fastingPlan, DEFAULT_LIFE_PROFILE)).toBe(355);
    expect(pushPastDawnBlocks(600, 30, samplePrayers, fastingPlan, DEFAULT_LIFE_PROFILE)).toBe(600);
  });

  it('computes free windows excluding prayer windows, Suhoor, and micro-gaps', () => {
    const windows = computeFreeWindows({
      prayers: samplePrayers,
      plan: { ...basePlan, isFastingToday: true },
      profile: DEFAULT_LIFE_PROFILE,
      todayIso: '2026-04-10',
      minGapMinutes: 20,
    });
    expect(windows.length).toBeGreaterThan(0);
    for (const w of windows) {
      expect(w.durationMin).toBeGreaterThanOrEqual(20);
      // Never overlaps Dhuhr [715, 740] or Suhoor [235, 280]
      expect(w.endMin <= 235 || w.startMin >= 320).toBe(true);
      expect(w.endMin <= 715 || w.startMin >= 740).toBe(true);
    }
  });
});
