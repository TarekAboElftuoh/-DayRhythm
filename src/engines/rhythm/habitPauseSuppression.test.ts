import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DynamicHabit, HabitPauseKind, LifeProfile } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { resolveHabitsForDay } from './resolveHabits';
import { buildDayTimelineModel } from './timelineBuilder';
import { habitAlarmOccurrences } from '../../app/habitAlarmOccurrences';
import { buildExactAlarms } from '../../app/buildExactAlarms';
import { checkHabitReminders } from '../../app/reminderCheckers/blockTaskHabitCheckers';
import type { ReminderCheckCtx, UseRemindersEffectParams } from '../../app/reminderCheckers/types';
import { input as alarmInput, plan, prayers } from '../../app/exactAlarmTestFixtures';

const TODAY = '2026-06-15';
const NO_TRAVEL = { active: false } as ReturnType<typeof alarmInput>['travelState'];

const FIXED_HABIT: DynamicHabit = {
  id: 'h_fixed',
  title: '📖 قراءة الصباح',
  status: 'active',
  anchor: 'after-wake',
  fixedTime24: '08:00',
  durationMin: 20,
  completedDates: [],
};

const FLEX_HABIT: DynamicHabit = {
  id: 'h_flex',
  title: '🚶 مشي',
  status: 'active',
  anchor: 'any-free-slot',
  durationMin: 15,
  completedDates: [],
};

const MAGNET_HABIT: DynamicHabit = {
  id: 'h_magnet',
  title: '💧 أذكار بعد الظهر',
  status: 'active',
  anchor: 'after-dhuhr',
  magnet: { period: 'dhuhr', edge: 'after', offsetMin: 10 },
  durationMin: 10,
  completedDates: [],
};

const ALL_HABITS = [FIXED_HABIT, FLEX_HABIT, MAGNET_HABIT];

function profileWithPause(kind: HabitPauseKind, startDate = '2026-06-14', endDate = '2026-06-16'): LifeProfile {
  return {
    ...DEFAULT_LIFE_PROFILE,
    enableWakeAlarm: false,
    habitPause: { kind, startDate, endDate },
  };
}

describe('1A7b: paused & skipped habits suppressed from schedule and alerts', () => {
  afterEach(() => vi.useRealTimers());

  it.each<HabitPauseKind>(['travel', 'illness', 'fasting', 'rest'])(
    'suppresses all habits from timeline, resolver, exact alarms, and reminders during active %s pause',
    (kind) => {
      const profile = profileWithPause(kind);
      const resolved = resolveHabitsForDay({
        habits: ALL_HABITS, prayers, plan, profile, occupiedBlocks: [], todayIso: TODAY,
      });
      expect(resolved.every((r) => !r.dueToday && r.slot === null)).toBe(true);

      const timeline = buildDayTimelineModel({
        prayers, plan, profile, habits: ALL_HABITS, blocks: [], todayIso: TODAY,
      });
      expect(timeline.placedBlocks.filter((b) => b.kind === 'habit')).toHaveLength(0);
      expect(timeline.unplacedBlocks.filter((b) => b.kind === 'habit')).toHaveLength(0);

      const occ = habitAlarmOccurrences({
        habits: ALL_HABITS, todayIso: TODAY, weekday: 1, prayers, plan, profile, travelState: NO_TRAVEL, resolved,
      });
      expect(occ).toHaveLength(0);

      vi.useFakeTimers();
      vi.setSystemTime(Date.UTC(2026, 5, 15, 6, 0, 0));
      const alarms = buildExactAlarms(alarmInput({
        todayCairoIso: TODAY,
        lifeProfile: profile,
        habits: ALL_HABITS,
        resolvedHabits: resolved,
        liveBlocks: [],
        sunlightSessions: [],
      }));
      expect(alarms.filter((a) => a.kind === 'habit')).toHaveLength(0);
      // Prayer adhan times remain untouched
      expect(prayers.find((p) => p.id === 'dhuhr')?.adhanMinutes).toBe(720);

      const triggerTaskAlert = vi.fn(() => true);
      const ctx: ReminderCheckCtx = {
        todayIso: TODAY,
        todayW: 1,
        canFireScheduled: () => true,
      };
      checkHabitReminders({
        habits: ALL_HABITS,
        lifeProfile: profile,
        lowEnergyActive: false,
        prayers,
        dailyRhythmPlan: plan,
        travelState: NO_TRAVEL,
        resolvedHabits: resolved,
        nowTickMin: 480,
        firedReminderKeysRef: { current: new Set() },
        triggerTaskAlert,
      } as unknown as UseRemindersEffectParams, ctx);
      expect(triggerTaskAlert).not.toHaveBeenCalled();
    },
  );

  it('suppresses only a per-habit skipped date while keeping other active habits scheduled and alerting', () => {
    const skippedFixed: DynamicHabit = { ...FIXED_HABIT, dayOutcomes: { [TODAY]: 'skipped' } };
    const habits = [skippedFixed, FLEX_HABIT];
    const profile: LifeProfile = { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: false };

    const resolved = resolveHabitsForDay({
      habits, prayers, plan, profile, occupiedBlocks: [], todayIso: TODAY,
    });
    const rSkipped = resolved.find((r) => r.habit.id === skippedFixed.id)!;
    const rActive = resolved.find((r) => r.habit.id === FLEX_HABIT.id)!;
    expect(rSkipped.dueToday).toBe(false);
    expect(rSkipped.slot).toBeNull();
    expect(rActive.dueToday).toBe(true);
    expect(rActive.slot).not.toBeNull();

    const timeline = buildDayTimelineModel({
      prayers, plan, profile, habits, blocks: [], todayIso: TODAY,
    });
    expect(timeline.placedBlocks.some((b) => b.habitId === skippedFixed.id)).toBe(false);
    expect(timeline.unplacedBlocks.some((b) => b.sourceId === skippedFixed.id)).toBe(false);
    expect(timeline.placedBlocks.some((b) => b.habitId === FLEX_HABIT.id)).toBe(true);

    const occ = habitAlarmOccurrences({
      habits, todayIso: TODAY, weekday: 1, prayers, plan, profile, travelState: NO_TRAVEL, resolved,
    });
    expect(occ.map((o) => o.habit.id)).toEqual([FLEX_HABIT.id]);

    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 5, 15, 0, 1, 0));
    const alarms = buildExactAlarms(alarmInput({
      todayCairoIso: TODAY,
      lifeProfile: profile,
      habits,
      resolvedHabits: resolved,
      liveBlocks: [],
      sunlightSessions: [],
    }));
    const habitAlarmIds = alarms.filter((a) => a.kind === 'habit').map((a) => a.habitId);
    expect(habitAlarmIds).not.toContain(skippedFixed.id);
    expect(habitAlarmIds).toContain(FLEX_HABIT.id);
  });

  it('resumes scheduling and alerts outside the profile habitPause date range', () => {
    const profile = profileWithPause('rest', '2026-06-10', '2026-06-14');
    const resolved = resolveHabitsForDay({
      habits: [FIXED_HABIT], prayers, plan, profile, occupiedBlocks: [], todayIso: TODAY,
    });
    expect(resolved[0].dueToday).toBe(true);
    expect(resolved[0].slot?.startMin).toBe(480);

    const occ = habitAlarmOccurrences({
      habits: [FIXED_HABIT], todayIso: TODAY, weekday: 1, prayers, plan, profile, travelState: NO_TRAVEL, resolved,
    });
    expect(occ).toHaveLength(1);
    expect(occ[0].startMin).toBe(480);
  });
});
