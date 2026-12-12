import type { DayTask, DynamicHabit, TaskPriority } from '../types/dayrhythm';
import type { AndroidNativeBridge, QuickActionSource, WaveTwoQuickAction } from '../services/nativeBridgeTypes';
import { MAX_QUICK_CAPTURE_CHARS } from '../types/rhythm/waveTwo';
import { DEFAULT_LISTS, newId } from '../components/dashboard/dayTaskModel';
import { localEventEmoji } from '../utils/emojiRules';

export const WIDGET_ACTION_RECEIPTS_KEY = 'dr.widgetActionReceipts';
const MAX_WIDGET_RECEIPTS = 200;
const VALID_SOURCES = new Set<string>(['qs_tile', 'shortcut', 'share', 'widget', 'overlay', 'hotkey', 'native_alert']);
const VALID_PRIORITIES = new Set<string>(['high', 'medium', 'low']);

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
    }
  | WaveTwoQuickAction;

export type UnifiedQuickAction = PendingWidgetAction;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isOptString(v: unknown): v is string | undefined {
  return v === undefined || typeof v === 'string';
}

function isOptBool(v: unknown): v is boolean | undefined {
  return v === undefined || typeof v === 'boolean';
}

function isOptNum(v: unknown): v is number | undefined {
  return v === undefined || isFiniteNumber(v);
}

export function isWaveTwoQuickAction(value: unknown): value is WaveTwoQuickAction {
  if (!value || typeof value !== 'object') return false;
  const actionId = Reflect.get(value, 'actionId');
  const kind = Reflect.get(value, 'kind');
  const timestampMs = Reflect.get(value, 'timestampMs');
  const source = Reflect.get(value, 'source');
  if (typeof actionId !== 'string' || !actionId.trim() || !isFiniteNumber(timestampMs)) return false;
  if (source !== undefined && (typeof source !== 'string' || !VALID_SOURCES.has(source))) return false;

  if (kind === 'capture_task') {
    const text = Reflect.get(value, 'text');
    const priority = Reflect.get(value, 'priority');
    if (typeof text !== 'string' || typeof source !== 'string') return false;
    const trimmed = text.trim();
    if (trimmed.length < 1 || trimmed.length > MAX_QUICK_CAPTURE_CHARS) return false;
    if (priority !== undefined && (typeof priority !== 'string' || !VALID_PRIORITIES.has(priority))) return false;
    return isOptNum(Reflect.get(value, 'durationMin')) && isOptString(Reflect.get(value, 'dueDate'));
  }
  if (kind === 'water_add') {
    return isOptNum(Reflect.get(value, 'cups')) && isOptString(Reflect.get(value, 'dateKey')) && isOptString(Reflect.get(value, 'waterOpId'));
  }
  if (kind === 'med_confirm') {
    return isOptString(Reflect.get(value, 'medicationId')) && isOptString(Reflect.get(value, 'doseTime24'))
      && isOptString(Reflect.get(value, 'occurrenceKey')) && isOptBool(Reflect.get(value, 'undo'));
  }
  if (kind === 'focus_toggle') return isOptString(Reflect.get(value, 'sessionId'));
  if (kind === 'quiet_toggle') return isOptBool(Reflect.get(value, 'enabled')) && isOptNum(Reflect.get(value, 'minutes'));
  return false;
}

export function isPendingWidgetAction(value: unknown): value is PendingWidgetAction {
  if (isWaveTwoQuickAction(value)) return true;
  if (!value || typeof value !== 'object') return false;
  const actionId = Reflect.get(value, 'actionId');
  const kind = Reflect.get(value, 'kind');
  if (typeof actionId !== 'string' || !actionId.trim()) return false;

  if (kind === 'add_task') {
    const title = Reflect.get(value, 'title');
    const timestampMs = Reflect.get(value, 'timestampMs');
    if (typeof title !== 'string' || !isFiniteNumber(timestampMs)) return false;
    const trimmed = title.trim();
    return trimmed.length >= 1 && trimmed.length <= MAX_QUICK_CAPTURE_CHARS;
  }
  if (kind !== 'toggle_task' && kind !== 'toggle_subtask' && kind !== 'toggle_habit') return false;
  if (typeof Reflect.get(value, 'completed') !== 'boolean') return false;
  return isOptString(Reflect.get(value, 'taskId')) && isOptString(Reflect.get(value, 'subtaskId'))
    && isOptString(Reflect.get(value, 'habitId')) && isOptNum(Reflect.get(value, 'timestampMs'));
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

export interface UnifiedQuickActionDeps {
  tasks: readonly DayTask[];
  patchTask: (id: string, changes: Partial<DayTask>) => void;
  upsertTask?: (task: DayTask) => void;
  habits: readonly DynamicHabit[];
  toggleHabitToday: (habitId: string) => void;
  todayIso: string;
  logWaterCup?: (opts?: { waterOpId?: string; dateKey?: string; requirePersistence?: boolean; cups?: number; source?: QuickActionSource }) => boolean | void;
  confirmMedication?: (opts: { medicationId?: string; doseTime24?: string; occurrenceKey?: string; undo?: boolean; atMs: number }) => boolean | void;
  toggleFocus?: (opts: { sessionId?: string; atMs: number }) => boolean | void;
  toggleQuiet?: (opts: { enabled?: boolean; minutes?: number; atMs: number }) => boolean | void;
}

export interface DrainWidgetActionsDeps extends UnifiedQuickActionDeps {
  bridge: Pick<AndroidNativeBridge, 'consumePendingWidgetActions' | 'ackWidgetAction'>;
}

function buildQuickDayTask(
  actionId: string,
  rawTitle: string,
  timestampMs: number,
  todayIso: string,
  opts?: { priority?: TaskPriority; durationMin?: number; dueDate?: string },
): DayTask {
  const title = rawTitle.trim().slice(0, MAX_QUICK_CAPTURE_CHARS);
  const safeSuffix = actionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  return {
    id: safeSuffix ? `t_w_${safeSuffix}` : newId(),
    title,
    emoji: localEventEmoji(title),
    completed: false,
    listId: DEFAULT_LISTS[0],
    priority: opts?.priority ?? 'medium',
    scheduledDate: todayIso,
    ...(opts?.dueDate ? { dueDate: opts.dueDate } : {}),
    ...(typeof opts?.durationMin === 'number' ? { durationMin: opts.durationMin } : {}),
    subtasks: [],
    createdAt: timestampMs,
    updatedAtMs: timestampMs,
  };
}

export function applyUnifiedQuickAction(entry: UnifiedQuickAction, deps: UnifiedQuickActionDeps): boolean {
  if (entry.kind === 'add_task' || entry.kind === 'capture_task') {
    if (!deps.upsertTask) return false;
    const raw = entry.kind === 'capture_task' ? entry.text : entry.title;
    const task = buildQuickDayTask(
      entry.actionId,
      raw,
      entry.timestampMs,
      deps.todayIso,
      entry.kind === 'capture_task' ? { priority: entry.priority, durationMin: entry.durationMin, dueDate: entry.dueDate } : undefined,
    );
    if (deps.tasks.some((t) => t.id === task.id && !t.deleted)) return false;
    deps.upsertTask(task);
    return true;
  }
  if (entry.kind === 'water_add') {
    return deps.logWaterCup?.({
      waterOpId: entry.waterOpId || entry.actionId,
      dateKey: entry.dateKey ?? deps.todayIso,
      requirePersistence: true,
      cups: entry.cups,
      source: entry.source,
    }) === true;
  }
  if (entry.kind === 'med_confirm') {
    if (!deps.confirmMedication) return false;
    return deps.confirmMedication({
      medicationId: entry.medicationId,
      doseTime24: entry.doseTime24,
      occurrenceKey: entry.occurrenceKey,
      undo: entry.undo,
      atMs: entry.timestampMs,
    }) !== false;
  }
  if (entry.kind === 'focus_toggle') {
    if (deps.toggleFocus) return deps.toggleFocus({ sessionId: entry.sessionId, atMs: entry.timestampMs }) !== false;
    return false;
  }
  if (entry.kind === 'quiet_toggle') {
    if (deps.toggleQuiet) return deps.toggleQuiet({ enabled: entry.enabled, minutes: entry.minutes, atMs: entry.timestampMs }) !== false;
    return false;
  }
  if (entry.kind === 'toggle_task' && entry.taskId) {
    const task = deps.tasks.find((t) => t.id === entry.taskId && !t.deleted);
    if (task && task.completed !== entry.completed) {
      deps.patchTask(task.id, { completed: entry.completed });
      return true;
    }
    return false;
  }
  if (entry.kind === 'toggle_subtask' && entry.taskId && entry.subtaskId) {
    const task = deps.tasks.find((t) => t.id === entry.taskId && !t.deleted);
    const sub = task?.subtasks.find((s) => s.id === entry.subtaskId);
    if (task && sub && sub.done !== entry.completed) {
      const atMs = entry.timestampMs ?? Date.now();
      deps.patchTask(task.id, {
        subtasks: task.subtasks.map((s) =>
          s.id === entry.subtaskId ? { ...s, done: entry.completed, completedAt: entry.completed ? atMs : undefined } : s
        ),
      });
      return true;
    }
    return false;
  }
  if (entry.kind === 'toggle_habit' && entry.habitId) {
    const habit = deps.habits.find((h) => h.id === entry.habitId);
    if (habit && habit.completedDates.includes(deps.todayIso) !== entry.completed) {
      deps.toggleHabitToday(habit.id);
      return true;
    }
  }
  return false;
}

export function drainPendingWidgetActions(deps: DrainWidgetActionsDeps): { drained: number; applied: number } {
  let raw = '';
  try { raw = deps.bridge.consumePendingWidgetActions?.() ?? ''; } catch { return { drained: 0, applied: 0 }; }
  if (!raw.trim()) return { drained: 0, applied: 0 };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { drained: 0, applied: 0 }; }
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
    if (applyUnifiedQuickAction(entry, deps)) applied += 1;
    receipts.add(entry.actionId);
    recordWidgetActionReceipt(entry.actionId);
    try { deps.bridge.ackWidgetAction?.(entry.actionId); } catch { /* ignore */ }
    drained += 1;
  }
  return { drained, applied };
}
