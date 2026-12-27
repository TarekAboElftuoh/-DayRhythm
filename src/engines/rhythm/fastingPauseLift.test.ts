import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { habitAlarmOccurrences } from '../../app/habitAlarmOccurrences';
import { buildHabitAlarms } from '../../app/exactAlarms/calendarHabitAlarms';
import { input, prayers } from '../../app/exactAlarmTestFixtures';
import { buildWidgetSnapshot } from '../../app/widgetSnapshotBuilder';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { computeDailyRhythmPlan } from './dailyPlan';
import { habitConsistency, habitPauseForPlan, recordHabitCompletion } from './habitPause';
import { resolveHabitsForDay } from './resolveHabits';

const TODAY = '2026-12-21';
const habit = {
  id: 'h-lift', title: '🚶 مشي', status: 'active', cadence: 'daily', anchor: 'after-wake', durationMin: 15,
  fixedTime24: '09:00', completedDates: [],
} as unknown as DynamicHabit;

function setup(kind: 'fasting' | 'travel', fastingOverride: 'auto' | 'normal') {
  const profile = {
    ...DEFAULT_LIFE_PROFILE, fastingDays: [1], enableWakeAlarm: false,
    habitPause: { kind, startDate: '2026-12-19', endDate: '2026-12-25' },
  };
  const plan = computeDailyRhythmPlan(profile, prayers, {
    todayWeekday: 1, tomorrowWeekday: 2, todayIso: TODAY, tomorrowIso: '2026-12-22', fastingOverride,
  });
  const resolved = resolveHabitsForDay({ habits: [habit], prayers, plan, profile, todayIso: TODAY, weekday: 1 });
  const alarms = buildHabitAlarms(input({
    todayCairoIso: TODAY, lifeProfile: profile, dailyRhythmPlan: plan, habits: [habit], resolvedHabits: resolved,
  }), { nowMs: 0, todayW: 1, snoozeMinutes: 5, msForMinuteToday: (m) => m * 60_000, isSilencedAt: () => false }).alarms;
  const widget = buildWidgetSnapshot({
    nowMs: Date.UTC(2026, 11, 21, 6), todayIso: TODAY, timeZone: 'UTC', sunMode: true, autoSun: false, prayers,
    dailyRhythmPlan: plan, tasks: [], resolvedHabits: resolved, liveBlocks: [], lifeProfile: profile,
  });
  return { profile, plan, resolved, alarms, widget };
}

describe('normal day lifts a fasting habit pause', () => {
  it('lists, places, rings and shows the habit on the widget', () => {
    const { resolved, alarms, widget } = setup('fasting', 'normal');
    expect(resolved[0]).toMatchObject({ dueToday: true, slot: { startMin: 540 } });
    expect(alarms).toHaveLength(1);
    expect(widget.habits[0]?.state).toBe('due');
  });

  it.each([['fasting', 'auto'], ['travel', 'normal']] as const)('keeps a %s pause when override is %s', (kind, override) => {
    const { resolved, alarms, widget } = setup(kind, override);
    expect(resolved[0]?.dueToday).toBe(false);
    expect(alarms).toHaveLength(0);
    expect(widget.habits[0]?.state).toBe('paused');
  });

  it('rings a sleep-linked habit that starts after midnight, before and after the date rolls', () => {
    const night = { ...habit, id: 'h-night', fixedTime24: undefined, magnet: { period: 'sleep', edge: 'before' } } as DynamicHabit;
    const ring = (override: 'auto' | 'normal') => {
      const { profile, plan } = setup('fasting', override);
      const late = { ...plan, bedtimeMin: 60, bedtimeAbsMin: 1500 };
      const shared = { prayers, profile, habits: [night], travelState: input().travelState };
      const evening = habitAlarmOccurrences({ ...shared, todayIso: TODAY, weekday: 1, plan: late });
      const nextDay = { ...plan, fastingPauseLiftedIso: undefined, previousBedtimeAbsMin: 1500 };
      const carried = habitAlarmOccurrences({ ...shared, todayIso: '2026-12-22', weekday: 2, plan: nextDay });
      return { evening, carried: carried.filter((o) => o.ledgerId.endsWith(`@${TODAY}`)) };
    };

    const paused = ring('auto');
    expect([...paused.evening, ...paused.carried]).toHaveLength(0);
    const lifted = ring('normal');
    expect(lifted.evening[0]?.fromToday).toBeGreaterThanOrEqual(1440);
    expect(lifted.carried).toHaveLength(1);
  });

  it('allows completion today while tomorrow and earlier paused days stay paused', () => {
    const { profile, plan } = setup('fasting', 'normal');
    const pause = habitPauseForPlan(profile.habitPause, plan, TODAY);
    const done = recordHabitCompletion(habit, TODAY, TODAY, true, pause);
    expect(done.completedDates).toEqual([TODAY]);
    expect(done.consistency30Day).toEqual(habitConsistency(done, TODAY, profile.habitPause));
    expect(habitPauseForPlan(profile.habitPause, plan, '2026-12-22')).toBe(profile.habitPause);
  });
});
