import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { countOpenTasks, migrateDayTask, rolloverDue, stampTask, toDoc, toSpircPayload, visibleTasks } from './dayTaskModel';

const base: DayTask = {
  id: 't_1', title: 'x', completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 100, updatedAtMs: 100,
};

const legacy = {
  id: 't_1', title: 'legacy', completed: true, listId: 'شغل', priority: 'high', createdAt: 500,
  dueDate: '2026-12-10', dueTime: '09:30', durationMin: 30, subtasks: [{ id: 's', title: 'a', done: true }], emoji: '📌',
};

describe('migrateDayTask', () => {
  it('is deterministic: updatedAtMs falls back to createdAt, then 0 — never Date.now()', () => {
    expect(migrateDayTask(legacy, 'x').updatedAtMs).toBe(500);
    expect(migrateDayTask({ id: 'a', title: 'b' }, 'x').updatedAtMs).toBe(0);
    expect(migrateDayTask({ ...legacy, updatedAtMs: 900 }, 'x').updatedAtMs).toBe(900);
    expect(migrateDayTask(legacy, 'x')).toEqual(migrateDayTask(legacy, 'x'));
  });

  it('mirrors scheduledDate/Time from legacy dueDate/Time and keeps due* intact', () => {
    const t = migrateDayTask(legacy, 'x');
    expect(t).toMatchObject({ dueDate: '2026-12-10', dueTime: '09:30', scheduledDate: '2026-12-10', scheduledTime: '09:30' });
    expect(migrateDayTask({ ...legacy, scheduledDate: '2026-12-11' }, 'x').scheduledDate).toBe('2026-12-11');
  });

  it('is idempotent through toDoc and drops completedAt on open tasks', () => {
    const rich = { ...legacy, notes: 'n', recurrence: { freq: 'weekly', interval: 2.4, byWeekday: [1, 9] }, completedAt: 7, actualDurationMin: 12 };
    const once = migrateDayTask(rich, 'x');
    expect(migrateDayTask(toDoc(once), 'x')).toEqual(once);
    expect(once.recurrence).toEqual({ freq: 'weekly', interval: 2, byWeekday: [1] });
    expect(migrateDayTask({ ...rich, completed: false }, 'x').completedAt).toBeUndefined();
  });

  it('keeps tombstones through the Spirc payload but never in the Firestore doc', () => {
    const tomb = migrateDayTask({ ...legacy, deleted: true }, 'x');
    expect(tomb.deleted).toBe(true);
    expect(toDoc(tomb)).not.toHaveProperty('deleted');
    expect(migrateDayTask(toSpircPayload(tomb), 'x')).toEqual(tomb);
  });

  it('omits undefined optionals from the doc (Firestore rejects undefined)', () => {
    expect(Object.values(toDoc(base)).includes(undefined)).toBe(false);
    expect(toDoc(base)).not.toHaveProperty('scheduledDate');
  });
});

describe('stampTask', () => {
  it('advances the clock monotonically', () => {
    expect(stampTask(undefined, base, 1000).updatedAtMs).toBe(1000);
    expect(stampTask({ ...base, updatedAtMs: 5000 }, base, 1000).updatedAtMs).toBe(5001);
  });

  it('sets completedAt on false→true, keeps it while completed, clears it on reopen', () => {
    const done = stampTask(base, { ...base, completed: true }, 2000);
    expect(done.completedAt).toBe(2000);
    expect(stampTask(done, { ...done, title: 'y' }, 3000).completedAt).toBe(2000);
    expect(stampTask(done, { ...done, completed: false }, 4000)).not.toHaveProperty('completedAt');
  });

  it('writes scheduled* in lockstep with due* (1A mirror)', () => {
    const s = stampTask(base, { ...base, dueDate: '2026-12-12', dueTime: '08:00' }, 1);
    expect(s).toMatchObject({ scheduledDate: '2026-12-12', scheduledTime: '08:00' });
    const cleared = stampTask(s, { ...s, dueDate: undefined, dueTime: undefined }, 2);
    expect(cleared).not.toHaveProperty('scheduledDate');
    expect(cleared).not.toHaveProperty('scheduledTime');
  });
});

describe('tombstone visibility', () => {
  it('hides tombstones from visible lists, counts and rollover', () => {
    const tomb: DayTask = { ...base, id: 't_2', deleted: true, dueDate: '2026-01-01' };
    const past: DayTask = { ...base, id: 't_3', dueDate: '2026-01-01' };
    expect(visibleTasks([base, tomb]).map((t) => t.id)).toEqual(['t_1']);
    expect(countOpenTasks([base, tomb])).toBe(1);
    expect(rolloverDue([tomb, past], '2026-12-10')).toEqual([{ ...past, dueDate: '2026-12-10', rolledOver: true }]);
  });
});
