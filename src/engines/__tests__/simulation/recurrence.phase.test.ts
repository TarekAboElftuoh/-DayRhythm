import { describe, expect, it } from 'vitest';
import type { DayTask, TaskRecurrence } from '../../../types/rhythm/dayTask';
import { applyRollover, migrateDayTask, schedulePatch, stampTask, toDoc } from '../../../components/dashboard/dayTaskModel';
import { spawnNextInstance } from '../../../components/dashboard/dayTaskRecurrence';
import { deferTaskPatch } from '../../rhythm/deferToday';

/** Every-N series with no deadline: the day it was planned on sets the cycle, not the day it rolled to. */
const task = (recurrence: TaskRecurrence, scheduledDate: string): DayTask => ({
  id: 'r', title: 't', completed: false, listId: 'عام', priority: 'medium', subtasks: [],
  recurrence, scheduledDate, createdAt: 1, updatedAtMs: 1,
});
const roll = (t: DayTask, ...days: string[]): DayTask => days.reduce((cur, day) => applyRollover([cur], day)[0], t);
const nextDate = (t: DayTask, completedIso: string): string | undefined => {
  const done = stampTask(t, { ...t, completed: true }, 100);
  return spawnNextInstance(done, [done], completedIso, 100)?.scheduledDate;
};
const reload = (t: DayTask): DayTask => migrateDayTask(JSON.parse(JSON.stringify(toDoc(t))), t.id);

describe('recurrence phase survives rollover without a deadline', () => {
  it.each<[string, TaskRecurrence, string, string, string]>([
    ['every 3 days', { freq: 'daily', interval: 3 }, '2026-03-01', '2026-03-02', '2026-03-04'],
    ['every 2 weeks, no rule day', { freq: 'weekly', interval: 2 }, '2026-03-02', '2026-03-04', '2026-03-16'],
    ['every 2 weeks on Monday', { freq: 'weekly', interval: 2, byWeekday: [1] }, '2026-03-02', '2026-03-10', '2026-03-16'],
    ['every 2 months', { freq: 'monthly', interval: 2 }, '2026-01-10', '2026-02-03', '2026-03-10'],
    ['every month on the 31st', { freq: 'monthly', interval: 1 }, '2026-01-31', '2026-02-02', '2026-02-28'],
  ])('%s', (_name, rec, planned, completed, expected) => {
    expect(nextDate(roll(task(rec, planned), completed), completed)).toBe(expected);
  });

  it('holds across several rollovers and a storage round trip', () => {
    const rolled = roll(task({ freq: 'daily', interval: 3 }, '2026-03-01'), '2026-03-02', '2026-03-03');
    expect(nextDate(reload(rolled), '2026-03-03')).toBe('2026-03-04');
    expect(nextDate(roll(reload(rolled), '2026-03-05'), '2026-03-05')).toBe('2026-03-07');
  });

  it('a today-only defer keeps the cycle, before and after another rollover', () => {
    const rolled = roll(task({ freq: 'daily', interval: 3 }, '2026-03-01'), '2026-03-02');
    const deferred = stampTask(rolled, { ...rolled, ...deferTaskPatch(rolled, '2026-03-02', 600) }, 50);
    expect(nextDate(deferred, '2026-03-02')).toBe('2026-03-04');
    expect(nextDate(roll(deferred, '2026-03-03'), '2026-03-03')).toBe('2026-03-04');
  });

  it('a real reschedule starts a new cycle', () => {
    const rolled = roll(task({ freq: 'daily', interval: 3 }, '2026-03-01'), '2026-03-02');
    const moved = stampTask(rolled, { ...rolled, ...schedulePatch('2026-03-06') }, 50);
    expect(nextDate(moved, '2026-03-06')).toBe('2026-03-09');
    expect(nextDate(roll(moved, '2026-03-07'), '2026-03-07')).toBe('2026-03-09');
  });

  it('drops a malformed stored phase', () => {
    const bad = migrateDayTask({ ...task({ freq: 'daily', interval: 3 }, '2026-03-02'), seriesPhase: { date: 'x', movedTo: 5 } }, 'r');
    expect(bad.seriesPhase).toBeUndefined();
  });
});
