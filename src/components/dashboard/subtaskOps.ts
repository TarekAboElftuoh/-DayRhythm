import type { Subtask } from '../../types/rhythm/dayTask';

/** Pure subtask toggle, display ordering, and progress helpers. */

/** Flips a subtask's `done` flag and sets or clears `completedAt` without mutating input. */
export function toggleSubtask(list: readonly Subtask[], id: string, now: number = Date.now()): Subtask[] {
  return list.map((s) => {
    if (s.id !== id) return s;
    if (s.done) return { id: s.id, title: s.title, done: false };
    return { id: s.id, title: s.title, done: true, completedAt: now };
  });
}

/** Display-only stable order: open subtasks first (input order), then done sorted by `completedAt` ascending. */
export function orderSubtasksForDisplay(list: readonly Subtask[]): Subtask[] {
  const open: Subtask[] = [];
  const done: Subtask[] = [];
  for (const s of list) (s.done ? done : open).push(s);
  done.sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  return [...open, ...done];
}

/** Counts completed vs total subtasks. */
export function subtaskProgress(list: readonly Subtask[]): { done: number; total: number } {
  let done = 0;
  for (const s of list) if (s.done) done += 1;
  return { done, total: list.length };
}
