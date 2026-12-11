import type { DayTask, DynamicHabit } from '../types/dayrhythm';
import type { AndroidNativeBridge } from '../services/nativeBridgeTypes';
import { DEFAULT_LISTS, newId } from '../components/dashboard/dayTaskModel';
import { localEventEmoji } from '../utils/emojiRules';

export const WIDGET_ACTION_RECEIPTS_KEY = 'dr.widgetActionReceipts';
const MAX_WIDGET_RECEIPTS = 200;
const MAX_ADD_TASK_TITLE_LEN = 200;

export type PendingWidgetAction =
  | {
      actionId: string;
      kind: 'toggle_task' | 'toggle_subtask' | 'toggle_habit';
      taskId?: string;
      subtaskId?: string;
      habitId?: string;
      completed: boolean;
      timestampMs?: number;
    }
  | {
      actionId: string;
      kind: 'add_task';
      title: string;
      timestampMs: number;
    };

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function isPendingWidgetAction(value: unknown): value is PendingWidgetAction {
  if (!value || typeof value !== 'object') return false;
  const actionId = Reflect.get(value, 'actionId');
  const kind = Reflect.get(value, 'kind');
  if (typeof actionId !== 'string' || !actionId.trim()) return false;

  if (kind === 'add_task') {
    const title = Reflect.get(value, 'title');
    const timestampMs = Reflect.get(value, 'timestampMs');
    if (typeof title !== 'string') return false;
    const trimmed = title.trim();
    if (trimmed.length < 1 || trimmed.length > MAX_ADD_TASK_TITLE_LEN) return false;
    if (!isFiniteNumber(timestampMs)) return false;
    return true;
  }

  if (kind !== 'toggle_task' && kind !== 'toggle_subtask' && kind !== 'toggle_habit') return false;
  const completed = Reflect.get(value, 'completed');
  if (typeof completed !== 'boolean') return false;

  const taskId = Reflect.get(value, 'taskId');
  const subtaskId = Reflect.get(value, 'subtaskId');
  const habitId = Reflect.get(value, 'habitId');
  const timestampMs = Reflect.get(value, 'timestampMs');
  if (taskId !== undefined && typeof taskId !== 'string') return false;
  if (subtaskId !== undefined && typeof subtaskId !== 'string') return false;
  if (habitId !== undefined && typeof habitId !== 'string') return false;
  if (timestampMs !== undefined && !isFiniteNumber(timestampMs)) return false;
  return true;
}

export function readWidgetActionReceipts(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(WIDGET_ACTION_RECEIPTS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function recordWidgetActionReceipt(actionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const next = readWidgetActionReceipts().filter((id) => id !== actionId);
    next.push(actionId);
    window.localStorage.setItem(WIDGET_ACTION_RECEIPTS_KEY, JSON.stringify(next.slice(-MAX_WIDGET_RECEIPTS)));
  } catch {
    // ignore storage failures
  }
}

export interface DrainWidgetActionsDeps {
  bridge: Pick<AndroidNativeBridge, 'consumePendingWidgetActions' | 'ackWidgetAction'>;
  tasks: readonly DayTask[];
  patchTask: (id: string, changes: Partial<DayTask>) => void;
  upsertTask?: (task: DayTask) => void;
  habits: readonly DynamicHabit[];
  toggleHabitToday: (habitId: string) => void;
  todayIso: string;
}

function buildQuickDayTask(actionId: string, rawTitle: string, timestampMs: number, todayIso: string): DayTask {
  const title = rawTitle.trim();
  const safeSuffix = actionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  return {
    id: safeSuffix ? `t_w_${safeSuffix}` : newId(),
    title,
    emoji: localEventEmoji(title),
    completed: false,
    listId: DEFAULT_LISTS[0],
    priority: 'medium',
    scheduledDate: todayIso,
    subtasks: [],
    createdAt: timestampMs,
    updatedAtMs: timestampMs,
  };
}

export function drainPendingWidgetActions(deps: DrainWidgetActionsDeps): { drained: number; applied: number } {
  let raw = '';
  try {
    raw = deps.bridge.consumePendingWidgetActions?.() ?? '';
  } catch {
    return { drained: 0, applied: 0 };
  }
  if (!raw.trim()) return { drained: 0, applied: 0 };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { drained: 0, applied: 0 };
  }
  if (!Array.isArray(parsed)) return { drained: 0, applied: 0 };

  const receipts = new Set(readWidgetActionReceipts());
  let drained = 0;
  let applied = 0;

  for (const entry of parsed) {
    if (!isPendingWidgetAction(entry)) continue;
    if (receipts.has(entry.actionId)) {
      try { deps.bridge.ackWidgetAction?.(entry.actionId); } catch { /* ignore */ }
      continue;
    }

    if (entry.kind === 'add_task') {
      if (deps.upsertTask) {
        const task = buildQuickDayTask(entry.actionId, entry.title, entry.timestampMs, deps.todayIso);
        if (!deps.tasks.some((t) => t.id === task.id && !t.deleted)) {
          deps.upsertTask(task);
          applied += 1;
        }
      }
    } else if (entry.kind === 'toggle_task' && entry.taskId) {
      const task = deps.tasks.find((t) => t.id === entry.taskId && !t.deleted);
      if (task && task.completed !== entry.completed) {
        deps.patchTask(task.id, { completed: entry.completed });
        applied += 1;
      }
    } else if (entry.kind === 'toggle_subtask' && entry.taskId && entry.subtaskId) {
      const task = deps.tasks.find((t) => t.id === entry.taskId && !t.deleted);
      const sub = task?.subtasks.find((s) => s.id === entry.subtaskId);
      if (task && sub && sub.done !== entry.completed) {
        const atMs = entry.timestampMs ?? Date.now();
        deps.patchTask(task.id, {
          subtasks: task.subtasks.map((s) =>
            s.id === entry.subtaskId ? { ...s, done: entry.completed, completedAt: entry.completed ? atMs : undefined } : s
          ),
        });
        applied += 1;
      }
    } else if (entry.kind === 'toggle_habit' && entry.habitId) {
      const habit = deps.habits.find((h) => h.id === entry.habitId);
      if (habit) {
        const isDone = habit.completedDates.includes(deps.todayIso);
        if (isDone !== entry.completed) {
          deps.toggleHabitToday(habit.id);
          applied += 1;
        }
      }
    }

    receipts.add(entry.actionId);
    recordWidgetActionReceipt(entry.actionId);
    try { deps.bridge.ackWidgetAction?.(entry.actionId); } catch { /* ignore */ }
    drained += 1;
  }

  return { drained, applied };
}
