import type { DayTask, TaskPriority } from '../types/rhythm/dayTask';
import { loadRolloverMode } from '../components/dashboard/rolloverMode';
import { ARCHIVE_LIST } from '../components/rituals/ritualWindow';
import type { ChatRequestPayload } from '../services/gemini/config';

const MAX_WIRE_TASKS = 30;
const MAX_NOTES = 200;
const MAX_SUBTASKS = 10;
const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

export type WireTask = NonNullable<ChatRequestPayload['tasks']>[number] & ReturnType<typeof taskDetails>;

/** Rich task fields for Gemini. Empty values are left out. */
export function taskDetails(t: DayTask) {
  const notes = t.notes?.trim().slice(0, MAX_NOTES);
  const { freq, interval, byWeekday, byMonthDay, basis, until } = t.recurrence ?? {};
  return {
    priority: t.priority,
    // A rolled-over task shows no time unless the user keeps times.
    ...(t.scheduledTime && !(t.rolledOver && loadRolloverMode() !== 'keep_time') && { time: t.scheduledTime }),
    ...(t.prayerAnchor && { prayerAnchor: t.prayerAnchor }),
    ...(t.durationMin && { durationMin: t.durationMin }),
    ...(t.dueDate && { deadline: t.dueDate }),
    ...(t.subtasks.length > 0 && {
      subtasks: t.subtasks.slice(0, MAX_SUBTASKS).map(({ id, title, done }) => ({ id, title, done })),
    }),
    ...(freq && { recurrence: { freq, interval, byWeekday, byMonthDay, basis, until } }),
    ...(notes && { notes }),
  };
}

export function toWireTask(t: DayTask): WireTask {
  return {
    id: t.id,
    taskListId: t.listId,
    taskListTitle: t.listId,
    title: t.title,
    status: t.completed ? 'completed' : 'needsAction',
    due: t.scheduledDate ?? t.dueDate,
    ...taskDetails(t),
  };
}

/** Open tasks first, soonest date then priority; completed and archived tasks only fill what is left. */
export function selectWireTasks(tasks: readonly DayTask[]): WireTask[] {
  const day = (t: DayTask) => t.scheduledDate ?? t.dueDate ?? '9999-99-99';
  return tasks
    .filter((t) => !t.deleted)
    .sort((a, b) =>
      Number(a.completed || a.listId === ARCHIVE_LIST) - Number(b.completed || b.listId === ARCHIVE_LIST)
      || day(a).localeCompare(day(b))
      || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
    .slice(0, MAX_WIRE_TASKS)
    .map(toWireTask);
}
