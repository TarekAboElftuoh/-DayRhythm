import { describe, it, expect } from 'vitest';
import {
  formatDurationAr,
  computeScientificHydration,
  computeMedicationDaysLeft,
  checkSmartScheduleConflict,
  computeDailyRhythmPlan,
  computeSeasonalSleepPlan,
  isFastingDay,
  resolveMedicationDosesForDay,
  buildMedicationAlarmEntries,
  buildSleepAlarmEntries,
  computeFreeWindows,
  findFreeTimeSlotsForToday,
  resolveHabitsForDay,
  buildDayTimelineModel,
  snapToValidFreeWindow,
  buildGhostSlotsForItem,
  DEFAULT_LIFE_PROFILE,
} from '../lifeRhythmEngine';
import { buildHabitMovePatch } from './habitMovePatch';
import { DynamicHabit, MedicationItem, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';


describe('Phase 3: Day Timeline & Magnetic Snap', () => {
  const winterPrayers: PrayerTimeItem[] = [
    { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🌅', adhanMinutes: 5 * 60 + 18, alarmMinutes: 5 * 60 + 18, isObligatory: true },
    { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '☀️', adhanMinutes: 6 * 60 + 48, alarmMinutes: 6 * 60 + 48, isObligatory: false },
    { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '🕌', adhanMinutes: 12 * 60, alarmMinutes: 12 * 60, isObligatory: true },
    { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🌤️', adhanMinutes: 14 * 60 + 55, alarmMinutes: 14 * 60 + 55, isObligatory: true },
    { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🌇', adhanMinutes: 17 * 60 + 10, alarmMinutes: 17 * 60 + 10, isObligatory: true },
    { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🌙', adhanMinutes: 18 * 60 + 35, alarmMinutes: 18 * 60 + 35, isObligatory: true },
  ];

  const summerPrayers: PrayerTimeItem[] = [
    { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🌅', adhanMinutes: 4 * 60 + 8, alarmMinutes: 4 * 60 + 8, isObligatory: true },
    { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '☀️', adhanMinutes: 5 * 60 + 50, alarmMinutes: 5 * 60 + 50, isObligatory: false },
    { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '🕌', adhanMinutes: 12 * 60 + 55, alarmMinutes: 12 * 60 + 55, isObligatory: true },
    { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🌤️', adhanMinutes: 16 * 60 + 30, alarmMinutes: 16 * 60 + 30, isObligatory: true },
    { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🌇', adhanMinutes: 20 * 60, alarmMinutes: 20 * 60, isObligatory: true },
    { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🌙', adhanMinutes: 21 * 60 + 35, alarmMinutes: 21 * 60 + 35, isObligatory: true },
  ];
  it('routes items colliding with sleep, prayers, Suhoor, nap, or blocked anchors to unplacedBlocks without overlapping locked time', () => {
    const ramadanPlan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, summerPrayers, {
      todayWeekday: 5,
      tomorrowWeekday: 6,
      todayIso: '2026-02-20',
      tomorrowIso: '2026-02-21',
      timeZone: 'Africa/Cairo',
    });

    const collidingBlocks: ScheduleBlock[] = [
      {
        id: 'blk_sleep_hit',
        emojiPair: '💻',
        categoryAr: 'مراجعة DevOps متأخرة',
        startMin: 1 * 60 + 30, // 01:30 AM inside night sleep
        durationMin: 45,
        minDurationMin: 30,
        isAnchor: false,
        travelGroup: 'B_WORK',
        canShiftEvening: false,
        completed: false,
        deleted: false,
        source: 'offline',
      },
      {
        id: 'blk_prayer_hit',
        emojiPair: '📞',
        categoryAr: 'مكالمة عمل',
        startMin: 12 * 60 + 58, // hits Dhuhr (12:55)
        durationMin: 30,
        minDurationMin: 15,
        isAnchor: false,
        travelGroup: 'B_WORK',
        canShiftEvening: true,
        completed: false,
        deleted: false,
        source: 'offline',
      },
      {
        id: 'blk_valid',
        emojiPair: '📚',
        categoryAr: 'مذاكرة برمجة',
        startMin: 11 * 60 + 35, // after the 05:08-11:23 core sleep block
        durationMin: 60,
        minDurationMin: 30,
        isAnchor: false,
        travelGroup: 'B_WORK',
        canShiftEvening: false,
        completed: false,
        deleted: false,
        source: 'offline',
      },
    ];

    const habits: DynamicHabit[] = [
      {
        id: 'h_post_fajr_blocked',
        title: 'قراءة بعد الفجر',
        status: 'active',
        anchor: 'after-fajr', // blocked by post-Fajr sleep in short_night -> must route to unplacedBlocks
        durationMin: 25,
        completedDates: [],
      },
      {
        id: 'h_duha_ok',
        title: 'ورد الضحى',
        status: 'active',
        anchor: 'duha',
        durationMin: 20,
        completedDates: [],
      },
    ];

    const timeline = buildDayTimelineModel({
      prayers: summerPrayers,
      plan: ramadanPlan,
      profile: DEFAULT_LIFE_PROFILE,
      habits,
      blocks: collidingBlocks,
      todayIso: '2026-02-20',
      weekday: 5,
      timeZone: 'Africa/Cairo',
    });

    // Locked blocks include prayers, Suhoor, Seasonal Sleep, post-Fajr sleep, and Qailulah nap
    expect(timeline.lockedBlocks.every((b) => b.isLocked)).toBe(true);
    expect(timeline.lockedBlocks.some((b) => b.kind === 'sleep')).toBe(true);
    expect(timeline.lockedBlocks.some((b) => b.kind === 'suhoor')).toBe(true);
    expect(timeline.lockedBlocks.filter((b) => b.kind === 'prayer')).toHaveLength(5);

    // Colliding blocks and blocked-anchor habit must go to unplacedBlocks, never placedBlocks
    const unplacedSourceIds = timeline.unplacedBlocks.map((u) => u.sourceId);
    expect(unplacedSourceIds).toContain('blk_sleep_hit');
    expect(unplacedSourceIds).toContain('blk_prayer_hit');
    expect(unplacedSourceIds).toContain('h_post_fajr_blocked');
    // The shorter 270m core ends 09:53, so the Duha habit now fits after it.
    expect(unplacedSourceIds).not.toContain('h_duha_ok');

    const sleepItem = timeline.unplacedBlocks.find((u) => u.sourceId === 'blk_sleep_hit')!;
    expect(sleepItem.conflictKind).toBe('sleep');
    expect(sleepItem.suggestedSlot).not.toBeNull();
    // Deep focus suggestion must stay outside Wind-Down Zone
    expect(sleepItem.suggestedSlot!.endMin).toBeLessThanOrEqual(timeline.windDownStartMin);

    const prayerItem = timeline.unplacedBlocks.find((u) => u.sourceId === 'blk_prayer_hit')!;
    expect(prayerItem.conflictKind).toBe('prayer');

    const placedIds = timeline.placedBlocks.map((p) => p.sourceId);
    expect(placedIds).toContain('blk_valid');
    expect(placedIds).toContain('h_duha_ok'); // Duha falls after the 270m core block
    expect(placedIds).not.toContain('blk_sleep_hit');
    expect(placedIds).not.toContain('blk_prayer_hit');
    expect(placedIds).not.toContain('h_post_fajr_blocked');
  });

  it('applies today-only dailyOverrides only on target date while keeping tomorrow dynamic anchor intact', async () => {
    const { sanitizeDynamicHabit } = await import('../../firebase');
    const todayIso = '2026-11-29';
    const tomorrowIso = '2026-11-30';

    const todayPlan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, winterPrayers, {
      todayWeekday: 0,
      tomorrowWeekday: 1,
      todayIso,
      tomorrowIso,
      fastingOverride: 'normal',
    });
    const tomorrowPlan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, winterPrayers, {
      todayWeekday: 1,
      tomorrowWeekday: 2,
      todayIso: tomorrowIso,
      tomorrowIso: '2026-12-01',
      fastingOverride: 'normal',
    });

    // Habit anchored permanently to 'duha' (~07:18), overridden today only to 15:30 (930m)
    const rawHabit: DynamicHabit = {
      id: 'h_override_test',
      title: 'قراءة تقنية',
      status: 'active',
      anchor: 'duha',
      durationMin: 30,
      completedDates: [],
      dailyOverrides: {
        [todayIso]: { startMin: 15 * 60 + 30, durationMin: 30, updatedAtMs: 1700000000000 },
      },
    };

    const sanitized = sanitizeDynamicHabit(rawHabit);
    expect(sanitized.dailyOverrides?.[todayIso]?.startMin).toBe(15 * 60 + 30);

    const todayTimeline = buildDayTimelineModel({
      prayers: winterPrayers,
      plan: todayPlan,
      profile: DEFAULT_LIFE_PROFILE,
      habits: [sanitized],
      todayIso,
      weekday: 0,
    });
    const placedToday = todayTimeline.placedBlocks.find((b) => b.habitId === 'h_override_test');
    expect(placedToday?.startMin).toBe(15 * 60 + 30);
    expect(placedToday?.isTodayOverride).toBe(true);

    // Tomorrow has no override -> dynamically uses permanent 'duha' anchor again
    const tomorrowTimeline = buildDayTimelineModel({
      prayers: winterPrayers,
      plan: tomorrowPlan,
      profile: DEFAULT_LIFE_PROFILE,
      habits: [sanitized],
      todayIso: tomorrowIso,
      weekday: 1,
    });
    const placedTomorrow = tomorrowTimeline.placedBlocks.find(
      (b) => b.habitId === 'h_override_test'
    );
    expect(placedTomorrow?.startMin).toBeLessThan(12 * 60);
    expect(placedTomorrow?.isTodayOverride).toBeUndefined();

    const resolvedTomorrow = resolveHabitsForDay({
      habits: [sanitized],
      prayers: winterPrayers,
      plan: tomorrowPlan,
      profile: DEFAULT_LIFE_PROFILE,
      todayIso: tomorrowIso,
      weekday: 1,
    });
    expect(resolvedTomorrow[0].slot?.startMin).toBeLessThan(12 * 60);
  });

  it('places a permanent fixed-time habit move at the exact new minute', () => {
    const todayIso = '2026-11-29';
    const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, winterPrayers, {
      todayWeekday: 0, tomorrowWeekday: 1, todayIso, tomorrowIso: '2026-11-30', fastingOverride: 'normal',
    });
    const habit: DynamicHabit = {
      id: 'h_fixed_move', title: 'ورد', status: 'active', anchor: 'duha', durationMin: 20, completedDates: [], fixedTime24: '08:00',
    };
    const patch = buildHabitMovePatch(habit, 'permanent', { startMin: 10 * 60 + 3, durationMin: 20, suggestedAnchor: 'duha' }, todayIso);
    expect(patch.fixedTime24).toBe('10:03');
    const moved: DynamicHabit = { ...habit, ...patch };
    const timeline = buildDayTimelineModel({
      prayers: winterPrayers, plan, profile: DEFAULT_LIFE_PROFILE, habits: [moved], todayIso, weekday: 0,
    });
    const placed = timeline.placedBlocks.find((b) => b.habitId === 'h_fixed_move');
    expect(placed?.startMin).toBe(10 * 60 + 3);
  });

  it('magnetic snap strictly rejects locked prayer and sleep intervals and snaps to nearest valid freeWindow', () => {
    const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, winterPrayers, {
      todayWeekday: 0,
      tomorrowWeekday: 1,
      todayIso: '2026-11-29',
      tomorrowIso: '2026-11-30',
      fastingOverride: 'normal',
    });
    const freeWindows = computeFreeWindows({
      prayers: winterPrayers,
      plan,
      profile: DEFAULT_LIFE_PROFILE,
      todayIso: '2026-11-29',
    });

    // Target Dhuhr prayer window (12:05) -> must jump over Dhuhr (11:55..12:20) into valid freeWindow
    const dhuhrTarget = 12 * 60 + 5;
    const snapFromPrayer = snapToValidFreeWindow({
      targetStartMin: dhuhrTarget,
      durationMin: 30,
      freeWindows,
      prayers: winterPrayers,
      plan,
      profile: DEFAULT_LIFE_PROFILE,
    });
    expect(snapFromPrayer.snapped).toBe(true);
    expect(snapFromPrayer.jumpedOverLocked).toBe(true);
    // Must not overlap Dhuhr [11:55..12:20]
    expect(snapFromPrayer.startMin < 12 * 60 + 20 && snapFromPrayer.endMin > 12 * 60 - 5).toBe(
      false
    );

    // Target deep inside night sleep (02:00 AM) -> must reject sleep and snap to earliest valid freeWindow after wake
    const snapFromSleep = snapToValidFreeWindow({
      targetStartMin: 2 * 60,
      durationMin: 30,
      freeWindows,
      prayers: winterPrayers,
      plan,
      profile: DEFAULT_LIFE_PROFILE,
    });
    expect(snapFromSleep.snapped).toBe(true);
    expect(snapFromSleep.jumpedOverLocked).toBe(true);
    expect(snapFromSleep.startMin).toBeGreaterThanOrEqual(plan.wakeMin);
    expect(snapFromSleep.endMin).toBeLessThanOrEqual(plan.bedtimeMin);

    // Ghost slots never overlap locked prayers or sleep
    const ghosts = buildGhostSlotsForItem({
      durationMin: 30,
      freeWindows,
      prayers: winterPrayers,
      plan,
      profile: DEFAULT_LIFE_PROFILE,
    });
    expect(ghosts.length).toBeGreaterThan(0);
    for (const g of ghosts) {
      expect(g.startMin).toBeGreaterThanOrEqual(plan.wakeMin);
      expect(g.endMin).toBeLessThanOrEqual(plan.bedtimeMin);
      for (const p of winterPrayers.filter((pr) => pr.isObligatory)) {
        expect(g.startMin < p.adhanMinutes + 20 && g.endMin > p.adhanMinutes - 5).toBe(false);
      }
    }
  });
});


describe('timed DayTasks on the timeline', () => {
  const prayers: PrayerTimeItem[] = [
    { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🌅', adhanMinutes: 5 * 60 + 18, alarmMinutes: 5 * 60 + 18, isObligatory: true },
    { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '🕌', adhanMinutes: 12 * 60, alarmMinutes: 12 * 60, isObligatory: true },
    { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🌤️', adhanMinutes: 14 * 60 + 55, alarmMinutes: 14 * 60 + 55, isObligatory: true },
    { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🌇', adhanMinutes: 17 * 60 + 10, alarmMinutes: 17 * 60 + 10, isObligatory: true },
    { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🌙', adhanMinutes: 18 * 60 + 35, alarmMinutes: 18 * 60 + 35, isObligatory: true },
  ];
  const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, prayers, {
    todayWeekday: 5, tomorrowWeekday: 6, todayIso: '2026-02-20', tomorrowIso: '2026-02-21', timeZone: 'Africa/Cairo',
  });
  const base = { prayers, plan, profile: DEFAULT_LIFE_PROFILE, todayIso: '2026-02-20', timeZone: 'Africa/Cairo', nowMin: 480 };
  const dt = (id: string, startMin: number, completed = false) => ({ id, title: `task ${id}`, emoji: '📞', startMin, completed });

  it('places zero-duration nodes (endMin === startMin) sorted by start', () => {
    const m = buildDayTimelineModel({ ...base, dayTasks: [dt('a', 600), dt('b', 540, true)] });
    const placed = m.placedBlocks.filter((p) => p.dayTaskId);
    expect(placed.map((p) => p.id)).toEqual(['placed_daytask_b', 'placed_daytask_a']);
    for (const p of placed) {
      expect(p.kind).toBe('task');
      expect(p.durationMin).toBe(0);
      expect(p.endMin).toBe(p.startMin);
    }
    expect(placed[0].completed).toBe(true);
    expect(placed[1].emoji).toBe('📞');
  });

  it('an open task inside a prayer window goes to the tray', () => {
    const m = buildDayTimelineModel({ ...base, dayTasks: [dt('p', 12 * 60 + 2)] });
    expect(m.placedBlocks.some((p) => p.dayTaskId === 'p')).toBe(false);
    expect(m.unplacedBlocks.find((u) => u.dayTaskId === 'p')).toMatchObject({ conflictKind: 'prayer', requestedStartMin: 12 * 60 + 2 });
  });

  it('reports free windows as computed before tasks claim them', () => {
    const without = buildDayTimelineModel({ ...base });
    const withTasks = buildDayTimelineModel({ ...base, dayTasks: [dt('a', 10 * 60), dt('b', 13 * 60)] });
    expect(withTasks.freeWindows).toEqual(without.freeWindows);
  });

  it('an open task inside sleep goes to the tray; a completed one stays at its minute', () => {
    const m = buildDayTimelineModel({ ...base, dayTasks: [dt('early', 60), dt('done', 70, true)] });
    expect(m.unplacedBlocks.find((u) => u.dayTaskId === 'early')).toMatchObject({ conflictKind: 'sleep', requestedStartMin: 60 });
    expect(m.placedBlocks.find((p) => p.dayTaskId === 'done')?.startMin).toBe(70);
  });
});
