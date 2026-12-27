import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { applySpircTaskDelta } from './dayTaskLww';
import { insertTask, toSpircPayload, visibleTasks } from './dayTaskModel';
import { spawnNextInstance, withdrawNextInstance } from './dayTaskRecurrence';

const root: DayTask = {
  id: 'r', title: 'r', completed: true, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1,
  scheduledDate: '2026-04-12', recurrence: { freq: 'daily', interval: 1 },
};
const spawn = (all: DayTask[], now: number) => spawnNextInstance(root, all, '2026-04-12', now);
const completed = () => insertTask([root], spawn([root], 10)!);

describe('reopening a repeating task', () => {
  it('takes back the untouched next instance, and completing again spawns one', () => {
    let all = completed();
    const gone = withdrawNextInstance(root, all, 10)!;
    all = insertTask(all, gone);
    expect(visibleTasks(all).map((t) => t.id)).toEqual(['r']);

    const again = spawn(all, 10)!;
    expect(again.updatedAtMs).toBeGreaterThan(gone.updatedAtMs);
    expect(visibleTasks(insertTask(all, again)).map((t) => t.id).sort()).toEqual(['r', 'r~1']);
    expect(withdrawNextInstance(root, insertTask(all, again), 20)).not.toBeNull();
  });

  it('keeps a next instance the user edited, and a user delete stays deleted', () => {
    const next = completed().find((t) => t.id === 'r~1')!;
    expect(withdrawNextInstance(root, [root, { ...next, updatedAtMs: 11 }], 12)).toBeNull();
    expect(spawn([root, { ...next, updatedAtMs: 11, deleted: true }], 12)).toBeNull();
  });

  it('carries the withdrawal to another device so it can spawn again', () => {
    const all = completed();
    const gone = withdrawNextInstance(root, all, 11)!;
    const other = applySpircTaskDelta(all, gone.id, toSpircPayload(gone), true, 12)!;
    expect(spawn(other, 13)).not.toBeNull();
  });
});
