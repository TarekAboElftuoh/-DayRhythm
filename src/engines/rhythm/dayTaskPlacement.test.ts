import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { ISO, plan, prayers, profile, sunSessions } from './magnetFixtures.test-helpers';
import { selectTimedDayTasksOn, selectUntimedDayTasksOn, type DayTaskLike, type TimedDayTask, type UntimedDayTask } from './dayTaskTimeline';
import { ROLLED_OVER_REASON_AR, UNTIMED_REASON_AR } from './dayTaskPlacement';
import { buildDayTimelineModel } from './timelineBuilder';

const habit = (id: string, extra: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'any-free-slot', durationMin: 30, completedDates: [], ...extra,
});
const timed = (id: string, startMin: number, extra: Partial<TimedDayTask> = {}): TimedDayTask =>
  ({ id, title: id, startMin, completed: false, ...extra });

const build = (p: { habits?: DynamicHabit[]; dayTasks?: TimedDayTask[]; untimedDayTasks?: UntimedDayTask[] } = {}) =>
  buildDayTimelineModel({ prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions, timeZone: 'Africa/Cairo', ...p });

const MAGHRIB = 1080;

describe('placeDayTasks: timed', () => {
  it('an open task inside Maghrib goes to the tray with kind prayer', () => {
    const m = build({ dayTasks: [timed('d1', MAGHRIB + 5, { durationMin: 10 })] });
    expect(m.placedBlocks.find((p) => p.dayTaskId === 'd1')).toBeUndefined();
    const u = m.unplacedBlocks.find((x) => x.dayTaskId === 'd1');
    expect(u).toMatchObject({ kind: 'task', conflictKind: 'prayer', requestedStartMin: MAGHRIB + 5, durationMin: 10 });
  });

  it('a point task at Maghrib collides too', () => {
    const m = build({ dayTasks: [timed('d1', MAGHRIB + 5)] });
    expect(m.unplacedBlocks.find((x) => x.dayTaskId === 'd1')?.conflictKind).toBe('prayer');
  });

  it('a completed task inside a prayer stays placed', () => {
    const m = build({ dayTasks: [timed('d1', MAGHRIB + 5, { completed: true })] });
    expect(m.placedBlocks.find((p) => p.dayTaskId === 'd1')).toMatchObject({ completed: true, startMin: MAGHRIB + 5 });
    expect(m.unplacedBlocks.some((x) => x.dayTaskId === 'd1')).toBe(false);
  });

  it('pushes an auto-placed habit off its time', () => {
    const free = build({ habits: [habit('h')] }).placedBlocks.find((p) => p.habitId === 'h')!;
    const m = build({ habits: [habit('h')], dayTasks: [timed('d1', free.startMin, { durationMin: 30 })] });
    const h = m.placedBlocks.find((p) => p.habitId === 'h')!;
    expect(m.placedBlocks.find((p) => p.dayTaskId === 'd1')).toMatchObject({ startMin: free.startMin, durationMin: 30 });
    expect(h.startMin >= free.startMin + 30 || h.endMin <= free.startMin).toBe(true);
  });

  it('a point task still reserves 5 minutes and keeps duration 0', () => {
    const free = build({ habits: [habit('h')] }).placedBlocks.find((p) => p.habitId === 'h')!;
    const m = build({ habits: [habit('h')], dayTasks: [timed('d1', free.startMin)] });
    const task = m.placedBlocks.find((p) => p.dayTaskId === 'd1')!;
    expect(task).toMatchObject({ durationMin: 0, endMin: free.startMin });
    const h = m.placedBlocks.find((p) => p.habitId === 'h')!;
    expect(h.startMin >= free.startMin + 5 || h.endMin <= free.startMin).toBe(true);
  });

  it('classifies energy from the title', () => {
    const m = build({ dayTasks: [timed('مذاكرة', 600, { durationMin: 60 }), timed('اتصال', 900)] });
    expect(m.placedBlocks.find((p) => p.dayTaskId === 'مذاكرة')?.energyCategory).toBe('deep_focus');
    expect(m.placedBlocks.find((p) => p.dayTaskId === 'اتصال')?.energyCategory).toBe('light');
  });
});

describe('placeDayTasks: untimed and rolled over', () => {
  const tasks: DayTaskLike[] = [
    { id: 'u1', title: 'بدون وقت', completed: false, scheduledDate: ISO },
    { id: 'u2', title: 'مرحّلة', completed: false, scheduledDate: ISO, scheduledTime: '10:00', rolledOver: true },
  ];

  it('both reach the tray with their reason and a 5-minute suggestion', () => {
    const m = build({ untimedDayTasks: selectUntimedDayTasksOn(tasks, ISO) });
    const u1 = m.unplacedBlocks.find((x) => x.dayTaskId === 'u1')!;
    const u2 = m.unplacedBlocks.find((x) => x.dayTaskId === 'u2')!;
    expect(u1).toMatchObject({ kind: 'task', conflictKind: 'anchor_unavailable', requestedStartMin: null, conflictReasonAr: UNTIMED_REASON_AR, durationMin: 0 });
    expect(u2).toMatchObject({ requestedStartMin: 600, conflictReasonAr: ROLLED_OVER_REASON_AR, durationMin: 0 });
    for (const u of [u1, u2]) expect(u.suggestedSlot!.endMin - u.suggestedSlot!.startMin).toBe(5);
    expect(u2.suggestedSlot!.startMin).toBe(600);
  });

  it('keep_time places the rolled-over task at its old time instead', () => {
    const m = build({
      dayTasks: selectTimedDayTasksOn(tasks, ISO, 'keep_time'),
      untimedDayTasks: selectUntimedDayTasksOn(tasks, ISO, 'keep_time'),
    });
    expect(m.placedBlocks.find((p) => p.dayTaskId === 'u2')?.startMin).toBe(600);
    expect(m.unplacedBlocks.map((x) => x.dayTaskId)).toEqual(['u1']);
  });
});
