/**
 * General-period and any-free habits: the Today list, called the way useAppScheduleDerived calls it, and the
 * grid, called the way useTimelineModel calls it, agree on placed-or-not and on the minute. Unplaced is silent.
 */
import { describe, expect, it } from 'vitest';
import type { DynamicHabit, GoogleTaskItem, ScheduleBlock } from '../../types/dayrhythm';
import { buildHabitAlarms } from '../../app/exactAlarms/calendarHabitAlarms';
import type { BuildExactAlarmsInput } from '../../app/exactAlarms/types';
import { ISO, plan, prayers, profile, sunSessions } from './magnetFixtures.test-helpers';
import { resolveHabitsForDay } from './resolveHabits';
import type { TimedDayTask } from './dayTaskTimeline';
import { buildDayTimelineModel } from './timelineBuilder';

const habit = (id: string, extra: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'any-free-slot', durationMin: 10, completedDates: [], ...extra,
});
const event = (startMin: number, endMin: number, title = 'موعد'): ScheduleBlock => ({
  id: `e${startMin}`, emojiPair: '📅', categoryAr: title, categoryEn: title, startMin, durationMin: endMin - startMin,
  minDurationMin: 5, isAnchor: false, travelGroup: 'B_WORK', canShiftEvening: false, completed: false, deleted: false,
});
const task = (time24: string, minutes: number, title = 'مهمة'): GoogleTaskItem =>
  ({ id: `t${time24}`, title, status: 'needsAction', due: `${ISO}T00:00:00.000Z`, notes: `⏰ ${time24} ⏱ ${minutes}m` }) as GoogleTaskItem;

function both(habits: DynamicHabit[], blocks: ScheduleBlock[] = [], googleTasks: GoogleTaskItem[] = [], dayTasks: TimedDayTask[] = []) {
  const base = { habits, prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions, timeZone: 'Africa/Cairo' };
  const list = resolveHabitsForDay({ ...base, occupiedBlocks: blocks, googleTasks, dayTasks });
  const model = buildDayTimelineModel({ ...base, blocks, googleTasks, dayTasks });
  const alarms = buildHabitAlarms(
    { habits, resolvedHabits: list, todayCairoIso: ISO, prayers, dailyRhythmPlan: plan, lifeProfile: profile, sunlightSessions: sunSessions, lowEnergyActive: false } as unknown as BuildExactAlarmsInput,
    { nowMs: 0, todayW: 2, snoozeMinutes: 5, msForMinuteToday: (m) => (m + 1) * 60_000, isSilencedAt: () => false }
  ).alarms;
  return habits.map((h) => {
    const alarm = alarms.find((a) => a.id.startsWith(`habit_${ISO}_${h.id}_`));
    return {
      id: h.id,
      list: list.find((r) => r.habit.id === h.id)?.slot?.startMin ?? null,
      grid: model.placedBlocks.find((p) => p.habitId === h.id)?.startMin ?? null,
      alarm: alarm ? alarm.triggerAtMs / 60_000 - 1 : null,
      listReason: list.find((r) => r.habit.id === h.id)?.skippedReasonAr,
      gridReason: model.unplacedBlocks.find((u) => u.sourceId === h.id)?.conflictReasonAr,
    };
  });
}

function agree(rows: ReturnType<typeof both>) {
  for (const r of rows) {
    expect({ list: r.list, alarm: r.alarm }, r.id).toEqual({ list: r.grid, alarm: r.grid });
    expect(r.listReason, r.id).toBe(r.gridReason);
  }
  return rows;
}

describe('flexible habit parity', () => {
  it('a period with no room leaves the habit unplaced in both, with the same reason and no alarm', () => {
    const [r] = agree(both([habit('long', { anchor: 'after-maghrib', durationMin: 90 })]));
    expect(r.grid).toBeNull();
    expect(r.listReason).toBeTruthy();
  });

  it('a 15-minute gap is seen by both', () => {
    const [r] = agree(both([habit('short', { anchor: 'after-dhuhr' })], [event(755, 910)]));
    expect(r.grid).toBe(740);
  });

  it('a timed DayTask that fills the period is seen by both', () => {
    const [r] = agree(both([habit('tasked', { anchor: 'after-asr' })], [], [], [{ id: 'd1', title: 'مهمة', startMin: 935, durationMin: 140, completed: false }]));
    expect(r.grid).toBeNull();
  });

  it('Google Tasks no longer occupy the timeline', () => {
    const [r] = agree(both([habit('tasked', { anchor: 'after-asr' })], [], [task('15:35', 140)]));
    expect(r.grid).not.toBeNull();
  });

  it('a point DayTask still blocks 5 minutes in both', () => {
    const [free] = both([habit('p', { durationMin: 10 })]);
    const [r] = agree(both([habit('p', { durationMin: 10 })], [], [], [{ id: 'd1', title: 'اتصال', startMin: free.grid!, completed: false }]));
    expect(r.grid).not.toBe(free.grid);
  });

  it('timed DayTasks reach the list and the grid alike', () => {
    agree(both([habit('free', { durationMin: 45 }), habit('after', { anchor: 'after-asr', durationMin: 30 })], [], [], [
      { id: 'd1', title: 'مراجعة', startMin: 935, durationMin: 60, completed: false },
      { id: 'd2', title: 'اتصال', startMin: 540, completed: false },
    ]));
  });

  it('any-free and deep-focus habits get the same minute', () => {
    agree(both([
      habit('free', { durationMin: 45 }),
      habit('مذاكرة', { durationMin: 60 }),
      habit('تمرين', { durationMin: 30 }),
      habit('after', { anchor: 'duha', durationMin: 30 }),
    ], [event(600, 630, 'برمجة')], [task('09:00', 30, 'مراجعة')]));
  });

  it('a deep-focus pinned habit keeps its buffer in both', () => {
    agree(both([habit('مذاكرة', { fixedTime24: '13:00', durationMin: 30 }), habit('next', { anchor: 'after-dhuhr', durationMin: 20 })]));
  });
});
