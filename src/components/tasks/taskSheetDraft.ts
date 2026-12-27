import type { DayTask, Subtask, TaskGridVisibility, TaskPriority, TaskRecurrence } from '../../types/rhythm/dayTask';
import type { PrayerAnchor } from '../../types/rhythm/waveOne';
import { samePrayerAnchor } from '../../engines/rhythm/prayerAnchorResolver';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { buildNewDayTask } from './newDayTask';

export type TaskSheetSeed = { scheduledDate: string; scheduledTime?: string };

export interface TaskSheetDraft {
  title: string;
  emoji?: string;
  emojiDismissed: boolean;
  priority: TaskPriority;
  listId: string;
  scheduledDate: string;
  scheduledTime: string;
  prayerAnchor?: PrayerAnchor | null;
  durationMin?: number;
  recurrence?: TaskRecurrence;
  dueDate?: string;
  notes: string;
  allowOverlap: boolean;
  gridVisibility: TaskGridVisibility;
  subtasks: Subtask[];
}

export type TaskSavePlan =
  | { kind: 'invalid' }
  | { kind: 'noop' }
  | { kind: 'create'; task: DayTask }
  | { kind: 'patch'; changes: Partial<DayTask> };

export const emptyDraft = (lists: readonly string[], seed?: TaskSheetSeed): TaskSheetDraft => ({
  title: '', emojiDismissed: false, priority: 'medium', listId: lists[0] ?? 'عام',
  scheduledDate: seed?.scheduledDate ?? '', scheduledTime: seed?.scheduledTime ?? '',
  notes: '', allowOverlap: false, gridVisibility: 'grid', subtasks: [],
});

export const draftFromTask = (task: DayTask): TaskSheetDraft => ({
  title: task.title,
  emoji: task.emoji,
  emojiDismissed: false,
  priority: task.priority,
  listId: task.listId,
  scheduledDate: task.scheduledDate ?? '',
  scheduledTime: task.scheduledTime ?? '',
  prayerAnchor: task.prayerAnchor ? { ...task.prayerAnchor } : null,
  durationMin: task.durationMin,
  recurrence: task.recurrence
    ? { ...task.recurrence, ...(task.recurrence.byWeekday ? { byWeekday: [...task.recurrence.byWeekday] } : {}) }
    : undefined,
  dueDate: task.dueDate,
  notes: task.notes ?? '',
  allowOverlap: Boolean(task.allowOverlap),
  gridVisibility: task.gridVisibility ?? 'grid',
  subtasks: task.subtasks.map((s) => ({ ...s })),
});

function sameRecurrence(a?: TaskRecurrence, b?: TaskRecurrence): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aw = a.byWeekday ?? [], bw = b.byWeekday ?? [];
  return a.freq === b.freq && a.interval === b.interval && a.byMonthDay === b.byMonthDay
    && a.basis === b.basis && a.until === b.until
    && aw.length === bw.length && aw.every((d, i) => d === bw[i]);
}

function normalizeSubtasks(next: readonly Subtask[], prev?: readonly Subtask[]): Subtask[] {
  const prevById = prev ? new Map(prev.map((s) => [s.id, s])) : null;
  return next.map((s) => {
    const old = prevById?.get(s.id);
    const completedAt = s.done ? (s.completedAt ?? (old?.done ? old.completedAt : undefined)) : undefined;
    return { id: s.id, title: s.title, done: s.done, ...(completedAt !== undefined ? { completedAt } : {}) };
  });
}

const sameSubtasks = (a: readonly Subtask[], b: readonly Subtask[]): boolean =>
  a.length === b.length && a.every((s, i) =>
    s.id === b[i].id && s.title === b[i].title && s.done === b[i].done && s.completedAt === b[i].completedAt);

/** Pure save planner for Add (`original === null`) and Edit (`original !== null`) task sheets. */
export function planTaskSave(
  original: DayTask | null,
  draft: TaskSheetDraft,
  todayIso: string,
  autoEmoji?: string,
): TaskSavePlan {
  const title = draft.title.trim();
  if (!title) return { kind: 'invalid' };

  const rawDate = draft.scheduledDate.trim();
  const rawTime = draft.scheduledTime.trim();
  const durationMin = draft.durationMin && draft.durationMin > 0 ? draft.durationMin : undefined;
  const notes = draft.notes.trim() || undefined;
  const dueDate = draft.dueDate?.trim() || undefined;

  if (!original) {
    const prayerAnchor = draft.prayerAnchor ?? undefined;
    const scheduledDate = rawDate || (rawTime || prayerAnchor || draft.recurrence ? todayIso : undefined);
    const scheduledTime = scheduledDate && rawTime ? rawTime : undefined;
    const emoji = draft.emojiDismissed ? undefined : (draft.emoji || autoEmoji || undefined);
    const allowOverlap = (scheduledTime || prayerAnchor) && draft.allowOverlap ? true : undefined;
    const gridVisibility = draft.gridVisibility !== 'grid' ? draft.gridVisibility : undefined;
    return {
      kind: 'create',
      task: buildNewDayTask({
        title, listId: draft.listId, priority: draft.priority, emoji,
        scheduledDate, scheduledTime, prayerAnchor: scheduledDate ? prayerAnchor : undefined,
        dueDate, durationMin, notes,
        recurrence: draft.recurrence, allowOverlap, gridVisibility, subtasks: normalizeSubtasks(draft.subtasks),
      }),
    };
  }

  const changes: Partial<DayTask> = {};
  if (title !== original.title) changes.title = title;
  const nextEmoji = draft.emojiDismissed ? undefined : (draft.emoji || undefined);
  if (nextEmoji !== (original.emoji || undefined)) changes.emoji = nextEmoji;
  if (draft.priority !== original.priority) changes.priority = draft.priority;
  if (draft.listId !== original.listId) changes.listId = draft.listId;

  const nextDate = rawDate || undefined;
  const nextTime = nextDate ? (rawTime || undefined) : undefined;
  const nextAnchor = nextDate ? (draft.prayerAnchor ?? null) : null;
  if (nextDate !== (original.scheduledDate || undefined) || nextTime !== (original.scheduledTime || undefined)) {
    Object.assign(changes, schedulePatch(nextDate, nextTime));
  }
  if (!samePrayerAnchor(original.prayerAnchor, nextAnchor)) {
    changes.prayerAnchor = nextAnchor;
    if (nextDate && original.rolledOver) changes.rolledOver = undefined;
  }

  const origDur = original.durationMin && original.durationMin > 0 ? original.durationMin : undefined;
  if (durationMin !== origDur) changes.durationMin = durationMin;
  if (!sameRecurrence(original.recurrence, draft.recurrence)) changes.recurrence = draft.recurrence;
  if (dueDate !== (original.dueDate || undefined)) changes.dueDate = dueDate;
  if (notes !== (original.notes?.trim() || undefined)) changes.notes = notes;

  const nextOverlap = (nextTime || nextAnchor) && draft.allowOverlap ? true : undefined;
  if (nextOverlap !== (original.allowOverlap ? true : undefined)) changes.allowOverlap = nextOverlap;

  if (draft.gridVisibility !== (original.gridVisibility ?? 'grid')) {
    changes.gridVisibility = draft.gridVisibility === 'grid' ? undefined : draft.gridVisibility;
  }

  const nextSubs = normalizeSubtasks(draft.subtasks, original.subtasks);
  if (!sameSubtasks(original.subtasks, nextSubs)) changes.subtasks = nextSubs;

  return Object.keys(changes).length === 0 ? { kind: 'noop' } : { kind: 'patch', changes };
}
