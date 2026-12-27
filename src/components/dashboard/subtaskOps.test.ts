import { describe, expect, it } from 'vitest';
import type { Subtask } from '../../types/rhythm/dayTask';
import { orderSubtasksForDisplay, subtaskProgress, toggleSubtask } from './subtaskOps';

describe('toggleSubtask', () => {
  it('sets completedAt when marking done and strips it when reopening without mutating input', () => {
    const initial: Subtask[] = [
      { id: 's1', title: 'أول', done: false },
      { id: 's2', title: 'تاني', done: true, completedAt: 500 },
    ];
    const done = toggleSubtask(initial, 's1', 1200);
    expect(done[0]).toEqual({ id: 's1', title: 'أول', done: true, completedAt: 1200 });
    expect(done[1]).toBe(initial[1]);
    expect(initial[0].done).toBe(false);

    const reopened = toggleSubtask(done, 's2', 1500);
    expect(reopened[1]).toEqual({ id: 's2', title: 'تاني', done: false });
    expect(reopened[1]).not.toHaveProperty('completedAt');
  });
});

describe('orderSubtasksForDisplay', () => {
  it('places open subtasks first in original order, then done sorted by completedAt ascending', () => {
    const list: Subtask[] = [
      { id: 'd2', title: 'done later', done: true, completedAt: 300 },
      { id: 'o1', title: 'open 1', done: false },
      { id: 'dLegacy', title: 'legacy done', done: true },
      { id: 'o2', title: 'open 2', done: false },
      { id: 'd1', title: 'done earlier', done: true, completedAt: 100 },
    ];
    const ordered = orderSubtasksForDisplay(list);
    expect(ordered.map((s) => s.id)).toEqual(['o1', 'o2', 'dLegacy', 'd1', 'd2']);
    expect(list.map((s) => s.id)).toEqual(['d2', 'o1', 'dLegacy', 'o2', 'd1']);
  });
});

describe('subtaskProgress', () => {
  it('reports done and total counts', () => {
    expect(subtaskProgress([])).toEqual({ done: 0, total: 0 });
    expect(subtaskProgress([
      { id: '1', title: 'a', done: true, completedAt: 1 },
      { id: '2', title: 'b', done: false },
      { id: '3', title: 'c', done: true },
    ])).toEqual({ done: 2, total: 3 });
  });
});
