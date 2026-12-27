import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/dayrhythm';
import { rolloverScheduled } from '../../components/dashboard/dayTaskModel';
import { spawnNextInstance } from '../../components/dashboard/dayTaskRecurrence';
import { rippleShiftFollowingBlocks } from '../../components/timeline/timelineRipple';
import { applyCascadeTaskPatches, buildCascadeTaskPatches, planCascadeReplan } from './cascadeReplan';
import { QUICK_DEFER_PRESETS } from './cascadeShift';
import { dayTaskCascadePatch, selectTimedDayTasksOn } from './dayTaskTimeline';
import { shiftTasksToday } from './deferToday';
import { ISO, plan, prayers, profile } from './magnetFixtures.test-helpers';
import { buildDayTimelineModel } from './timelineBuilder';

/** Dhuhr 12:00, protected from 11:55, over at 12:20. */
const TOMORROW = '2026-12-02';
const task = (id: string, scheduledTime: string, over: Partial<DayTask> = {}): DayTask => ({
  id, title: id, completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1,
  scheduledDate: ISO, dueDate: ISO, scheduledTime, durationMin: 20, ...over,
});
const daily = (id: string, time: string, over: Partial<DayTask> = {}) => task(id, time, { recurrence: { freq: 'daily', interval: 1 }, ...over });
const modelOf = (tasks: DayTask[]) => buildDayTimelineModel({
  prayers, plan, profile, todayIso: ISO, weekday: 2, habits: [], dayTasks: selectTimedDayTasksOn(tasks, ISO),
});
const nextDay = (tasks: DayTask[], id: string) => {
  const done = { ...tasks.find((t) => t.id === id)!, completed: true };
  return spawnNextInstance(done, tasks, ISO, 5);
};
const timeOf = (tasks: DayTask[], id: string) => tasks.find((t) => t.id === id)?.scheduledTime;

function quickDefer(tasks: DayTask[], shiftMin: number) {
  const { placedBlocks, lockedBlocks } = modelOf(tasks);
  const anchorItem = placedBlocks.find((b) => b.dayTaskId === 'first')!;
  const changes = rippleShiftFollowingBlocks({ anchorItem, placedBlocks, lockedBlocks, shiftMin });
  const shift = shiftTasksToday(tasks, changes.map((c) => ({ id: c.item.dayTaskId!, changes: dayTaskCascadePatch(ISO, c.nextStartMin) })), ISO);
  return { after: applyCascadeTaskPatches(tasks, shift.patches), undo: shift.undo };
}
function cascade(tasks: DayTask[], shiftMin: number, nowMin: number, bedtimeMin = 1380) {
  const { placedBlocks, lockedBlocks } = modelOf(tasks);
  const cascadePlan = planCascadeReplan({ placedBlocks, lockedBlocks, nowMin, shiftMin, bedtimeMin, todayIso: ISO });
  const shift = shiftTasksToday(tasks, buildCascadeTaskPatches(cascadePlan, { todayIso: ISO }), ISO);
  return { after: applyCascadeTaskPatches(tasks, shift.patches), undo: shift.undo };
}

it('offers the alert snooze choices', () => expect(QUICK_DEFER_PRESETS).toEqual([5, 10, 15]));

describe.each(QUICK_DEFER_PRESETS)('quick defer by %i minutes', (min) => {
  it('moves a repeating and a one-off task today, and keeps tomorrow as it was', () => {
    const { after } = quickDefer([task('first', '08:30'), daily('repeat', '09:00'), task('once', '10:00')], min);
    const mm = String(min).padStart(2, '0');
    expect(timeOf(after, 'repeat')).toBe(`09:${mm}`);
    expect(timeOf(after, 'once')).toBe(`10:${mm}`);
    expect(after.find((t) => t.id === 'once')).not.toHaveProperty('deferredFrom');
    expect(modelOf(after).placedBlocks.find((b) => b.dayTaskId === 'repeat')?.startMin).toBe(540 + min);
    expect(nextDay(after, 'repeat')).toMatchObject({ scheduledDate: TOMORROW, scheduledTime: '09:00' });
  });

  it('goes past a prayer it would run into, today only', () => {
    const { after } = quickDefer([task('first', '09:00'), daily('repeat', '11:35')], min);
    expect(timeOf(after, 'repeat')).toBe('12:20');
    expect(nextDay(after, 'repeat')?.scheduledTime).toBe('11:35');
  });
});

describe('cascade', () => {
  it('moves a repeating task today, past the prayer, and keeps tomorrow as it was', () => {
    const { after } = cascade([daily('a', '09:00'), daily('b', '11:30', { durationMin: 25 })], 15, 540);
    expect(timeOf(after, 'a')).toBe('09:15');
    expect(nextDay(after, 'a')).toMatchObject({ scheduledDate: TOMORROW, scheduledTime: '09:00' });
    const late = cascade([daily('b', '11:30', { durationMin: 25 })], 15, 600).after;
    expect(timeOf(late, 'b')).toBe('12:20');
    expect(nextDay(late, 'b')?.scheduledTime).toBe('11:30');
  });

  it('keeps the own time of a repeating task that no longer fits today', () => {
    const { after } = cascade([daily('a', '22:35')], 15, 1300);
    expect(timeOf(after, 'a')).toBeUndefined();
    expect(nextDay(after, 'a')?.scheduledTime).toBe('22:35');
  });
});

describe('after a today-only shift', () => {
  const linked = daily('repeat', '09:00', { scheduledTime: undefined, prayerAnchor: { ref: 'dhuhr', edge: 'after', offsetMin: 40 } as DayTask['prayerAnchor'] });

  it('undo restores the exact earlier schedule after repeated defers', () => {
    const start = [task('first', '08:30'), daily('repeat', '09:00')];
    const once = quickDefer(start, 10);
    const twice = quickDefer(once.after, 15);
    expect(timeOf(twice.after, 'repeat')).toBe('09:25');
    expect(nextDay(twice.after, 'repeat')?.scheduledTime).toBe('09:00');
    expect(applyCascadeTaskPatches(applyCascadeTaskPatches(twice.after, twice.undo), once.undo)).toEqual(start);
  });

  it('keeps a prayer link for the next day, and undo brings it back', () => {
    const shift = shiftTasksToday([linked], [{ id: 'repeat', changes: dayTaskCascadePatch(ISO, 800) }], ISO);
    const after = applyCascadeTaskPatches([linked], shift.patches);
    expect(after[0]).toMatchObject({ scheduledTime: '13:20', prayerAnchor: null });
    expect(nextDay(after, 'repeat')?.prayerAnchor).toEqual(linked.prayerAnchor);
    expect(applyCascadeTaskPatches(after, shift.undo)).toEqual([linked]);
  });

  it('an unfinished task rolls to the next day at its own time', () => {
    const { after } = quickDefer([task('first', '08:30'), daily('repeat', '09:00')], 15);
    expect(rolloverScheduled(after, TOMORROW, 'keep_time').find((t) => t.id === 'repeat')).toMatchObject({ scheduledDate: TOMORROW, scheduledTime: '09:00' });
  });
});
