import { describe, expect, it, vi } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { countOpenTasks, migrateDayTask, rolloverScheduled, schedulePatch, stampTask, toDoc, toSpircPayload, visibleTasks } from './dayTaskModel';
import { LS_ROLLOVER_MODE, loadRolloverMode, saveRolloverMode } from './rolloverMode';
import { buildNewDayTask, isInboxTask } from '../tasks/newDayTask';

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

  it('fills scheduledDate/Time from legacy dueDate/Time and keeps due* intact', () => {
    const t = migrateDayTask(legacy, 'x');
    expect(t).toMatchObject({ dueDate: '2026-12-10', dueTime: '09:30', scheduledDate: '2026-12-10', scheduledTime: '09:30' });
    expect(migrateDayTask({ ...legacy, scheduledDate: '2026-12-11' }, 'x').scheduledDate).toBe('2026-12-11');
  });

  it('never resurrects a cleared schedule on a row that already has the LWW clock', () => {
    const cleared = migrateDayTask({ ...legacy, updatedAtMs: 900 }, 'x');
    expect(cleared).toMatchObject({ dueDate: '2026-12-10', dueTime: '09:30' });
    expect(cleared).not.toHaveProperty('scheduledDate');
    expect(cleared).not.toHaveProperty('scheduledTime');
    const unplaced = migrateDayTask({ ...legacy, updatedAtMs: 900, scheduledDate: '2026-12-10' }, 'x');
    expect(unplaced).not.toHaveProperty('scheduledTime');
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

  it('round-trips enabled overlap through Firestore and Spirc', () => {
    const task = migrateDayTask({ ...base, allowOverlap: true }, 'x');
    expect(task.allowOverlap).toBe(true);
    for (const serialize of [toDoc, toSpircPayload]) {
      const doc = serialize(task);
      expect(doc.allowOverlap).toBe(true);
      expect(migrateDayTask(doc, 'x')).toEqual(task);
    }
    expect(toDoc({ ...base, allowOverlap: false })).not.toHaveProperty('allowOverlap');
    expect(migrateDayTask({ ...base, allowOverlap: 'true' }, 'x')).not.toHaveProperty('allowOverlap');
  });

  it('round-trips subtask completedAt when done, drops when open, and loads legacy subtasks', () => {
    const raw = {
      ...base,
      subtasks: [
        { id: 's1', title: 'done', done: true, completedAt: 777 },
        { id: 's2', title: 'open', done: false, completedAt: 888 },
        { id: 's3', title: 'legacy', done: true },
      ],
    };
    const migrated = migrateDayTask(raw, 'x');
    expect(migrated.subtasks).toEqual([
      { id: 's1', title: 'done', done: true, completedAt: 777 },
      { id: 's2', title: 'open', done: false },
      { id: 's3', title: 'legacy', done: true },
    ]);
    expect(migrated.subtasks[1]).not.toHaveProperty('completedAt');
    expect(migrated.subtasks[2]).not.toHaveProperty('completedAt');
    expect(toDoc(migrated).subtasks).toEqual(migrated.subtasks);
    expect(toDoc({ ...base, subtasks: [{ id: 's4', title: 'bad', done: false, completedAt: 999 }] }).subtasks[0])
      .not.toHaveProperty('completedAt');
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

  it('leaves the schedule and the deadline independent', () => {
    const s = stampTask(base, { ...base, dueDate: '2026-12-12', dueTime: '08:00' }, 1);
    expect(s).not.toHaveProperty('scheduledDate');
    expect(s).not.toHaveProperty('scheduledTime');
    const moved = stampTask(s, { ...s, scheduledDate: '2026-12-14', scheduledTime: '10:00' }, 2);
    expect(moved).toMatchObject({ dueDate: '2026-12-12', scheduledDate: '2026-12-14', scheduledTime: '10:00' });
  });
});

describe('schedulePatch', () => {
  it('sets or clears the schedule and always clears rolledOver', () => {
    expect(schedulePatch('2026-12-12', '08:00')).toStrictEqual({ scheduledDate: '2026-12-12', scheduledTime: '08:00', rolledOver: undefined });
    expect(schedulePatch('', '')).toStrictEqual({ scheduledDate: undefined, scheduledTime: undefined, rolledOver: undefined });
  });
});

describe('rolloverScheduled', () => {
  const past: DayTask = { ...base, dueDate: '2026-12-01', scheduledDate: '2026-12-09', scheduledTime: '09:00' };

  it.each(['tray', 'keep_time'] as const)('%s: moves the schedule to today, keeps the time and the deadline', (mode) => {
    expect(rolloverScheduled([past], '2026-12-10', mode)).toEqual([{ ...past, scheduledDate: '2026-12-10', rolledOver: true }]);
  });

  it('unschedule: drops the time, keeps the deadline', () => {
    const [t] = rolloverScheduled([past], '2026-12-10', 'unschedule');
    expect(t).toMatchObject({ dueDate: '2026-12-01', scheduledDate: '2026-12-10', rolledOver: true });
    expect(toDoc(t)).not.toHaveProperty('scheduledTime');
  });

  it('skips completed, current, unscheduled and deadline-only tasks', () => {
    expect(rolloverScheduled([
      { ...past, completed: true }, { ...past, scheduledDate: '2026-12-10' }, { ...base, dueDate: '2026-01-01' }, base,
    ], '2026-12-10')).toEqual([]);
  });

  it('reads the persisted mode, defaulting to tray', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    });
    expect(loadRolloverMode()).toBe('tray');
    saveRolloverMode('keep_time');
    expect(loadRolloverMode()).toBe('keep_time');
    store.set(LS_ROLLOVER_MODE, 'bogus');
    expect(loadRolloverMode()).toBe('tray');
    vi.unstubAllGlobals();
  });
});

describe('tombstone visibility', () => {
  it('hides tombstones from visible lists, counts and rollover', () => {
    const tomb: DayTask = { ...base, id: 't_2', deleted: true, scheduledDate: '2026-01-01' };
    const past: DayTask = { ...base, id: 't_3', scheduledDate: '2026-01-01' };
    expect(visibleTasks([base, tomb]).map((t) => t.id)).toEqual(['t_1']);
    expect(countOpenTasks([base, tomb])).toBe(1);
    expect(rolloverScheduled([tomb, past], '2026-12-10')).toEqual([{ ...past, scheduledDate: '2026-12-10', rolledOver: true }]);
  });
});

describe('recurrence series fields', () => {
  const row = { ...base, seriesId: 't_root', seq: 0, recurrence: { freq: 'monthly', interval: 1, byMonthDay: 31, basis: 'completion' } };

  it('round-trips byMonthDay, basis, seriesId and seq (including 0)', () => {
    const t = migrateDayTask(row, 'x');
    expect(t).toMatchObject({ seriesId: 't_root', seq: 0, recurrence: { byMonthDay: 31, basis: 'completion' } });
    expect(migrateDayTask(toDoc(t), 'x')).toEqual(t);
    expect(toDoc(t)).toMatchObject({ seriesId: 't_root', seq: 0 });
  });

  it('drops invalid values', () => {
    for (const bad of [0, 32, 1.5, '3']) {
      const t = migrateDayTask({ ...row, seriesId: '', seq: bad === 0 ? -1 : bad === 32 ? 1.5 : '1', recurrence: { freq: 'monthly', interval: 1, byMonthDay: bad, basis: 'x' } }, 'x');
      expect(t.recurrence).toEqual({ freq: 'monthly', interval: 1 });
      expect(t).not.toHaveProperty('seriesId');
      expect(t).not.toHaveProperty('seq');
    }
  });
});

describe('buildNewDayTask / isInboxTask', () => {
  const draft = { title: 'n', listId: 'عام', priority: 'low' } as const;

  it('defaults the deadline to the scheduled date and keeps an explicit one', () => {
    const full = { ...draft, scheduledDate: '2026-12-12', scheduledTime: '08:00', durationMin: 30, notes: 'x', recurrence: { freq: 'daily', interval: 1 } } as const;
    const t = buildNewDayTask(full, 50);
    expect(t).toMatchObject({ ...full, dueDate: '2026-12-12', completed: false, subtasks: [], createdAt: 50, updatedAtMs: 50 });
    expect(buildNewDayTask({ ...full, dueDate: '2026-12-20' }, 50).dueDate).toBe('2026-12-20');
  });

  it('omits absent optionals and accepts optional subtasks', () => {
    const t = buildNewDayTask({ ...draft, durationMin: 0, subtasks: [{ id: 's1', title: 'خطوة', done: false }] }, 50);
    expect(Object.values(t).includes(undefined)).toBe(false);
    expect(t).not.toHaveProperty('dueDate');
    expect(t).not.toHaveProperty('durationMin');
    expect(t.subtasks).toEqual([{ id: 's1', title: 'خطوة', done: false }]);
  });

  it('inbox = live, open and unscheduled', () => {
    expect(isInboxTask(base)).toBe(true);
    expect(isInboxTask({ ...base, dueDate: '2026-12-12' })).toBe(true);
    expect(isInboxTask({ ...base, completed: true })).toBe(false);
    expect(isInboxTask({ ...base, deleted: true })).toBe(false);
    expect(isInboxTask({ ...base, scheduledDate: '2026-12-12' })).toBe(false);
  });
});
