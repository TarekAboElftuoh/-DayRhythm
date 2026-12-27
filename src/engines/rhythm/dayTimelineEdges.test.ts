import { describe, it, expect } from 'vitest';
import {
  computeDailyRhythmPlan,
  resolveHabitsForDay,
  buildDayTimelineModel,
  DEFAULT_LIFE_PROFILE,
} from '../lifeRhythmEngine';
import { buildHabitMovePatch } from './habitMovePatch';
import { DynamicHabit, PrayerTimeItem } from '../../types/dayrhythm';

describe('Phase 3: Day Timeline overrides & fixed moves', () => {
  const winterPrayers: PrayerTimeItem[] = [
    { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🌅', adhanMinutes: 5 * 60 + 18, alarmMinutes: 5 * 60 + 18, isObligatory: true },
    { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '☀️', adhanMinutes: 6 * 60 + 48, alarmMinutes: 6 * 60 + 48, isObligatory: false },
    { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '🕌', adhanMinutes: 12 * 60, alarmMinutes: 12 * 60, isObligatory: true },
    { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🌤️', adhanMinutes: 14 * 60 + 55, alarmMinutes: 14 * 60 + 55, isObligatory: true },
    { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🌇', adhanMinutes: 17 * 60 + 10, alarmMinutes: 17 * 60 + 10, isObligatory: true },
    { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🌙', adhanMinutes: 18 * 60 + 35, alarmMinutes: 18 * 60 + 35, isObligatory: true },
  ];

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
