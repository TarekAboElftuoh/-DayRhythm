import type { DayTask, Subtask } from '../../types/rhythm/dayTask';
import { newId } from '../dashboard/dayTaskModel';
import type { NewTaskDraft } from './taskTypes';

/** Live, open and not on any day. */
export const isInboxTask = (t: DayTask): boolean => !t.deleted && !t.completed && !t.scheduledDate;

/** The one way a new DayTask is built (composer, free-gap picker). Absent optionals are omitted. */
export function buildNewDayTask(draft: NewTaskDraft & { subtasks?: Subtask[] }, now: number = Date.now()): DayTask {
  const subtasks: Subtask[] = (draft.subtasks ?? []).map((s) => ({
    id: s.id, title: s.title, done: s.done, ...(s.done && s.completedAt !== undefined ? { completedAt: s.completedAt } : {}),
  }));
  const task: DayTask = {
    id: newId(), title: draft.title, completed: false, listId: draft.listId, priority: draft.priority,
    subtasks, createdAt: now, updatedAtMs: now,
  };
  const dueDate = draft.dueDate ?? draft.scheduledDate;
  if (draft.emoji) task.emoji = draft.emoji;
  if (draft.scheduledDate) task.scheduledDate = draft.scheduledDate;
  if (draft.scheduledTime) task.scheduledTime = draft.scheduledTime;
  if (draft.prayerAnchor) task.prayerAnchor = { ...draft.prayerAnchor };
  if (dueDate) task.dueDate = dueDate;
  if (draft.durationMin && draft.durationMin > 0) task.durationMin = draft.durationMin;
  if (draft.notes) task.notes = draft.notes;
  if (draft.recurrence) task.recurrence = draft.recurrence;
  if (draft.allowOverlap && draft.scheduledTime) task.allowOverlap = true;
  if (draft.scheduledDate && (draft.gridVisibility === 'system' || draft.gridVisibility === 'hidden')) {
    task.gridVisibility = draft.gridVisibility;
  }
  return task;
}
