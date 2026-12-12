import type { DayTask, TaskPriority } from '../types/dayrhythm';
import type { WaveTwoQuickAction } from '../services/nativeBridgeTypes';
import { MAX_QUICK_CAPTURE_CHARS } from '../types/rhythm/waveTwo';
import { DEFAULT_LISTS, newId } from '../components/dashboard/dayTaskModel';
import { parseQuickCapture } from '../engines/rhythm/quickCaptureParser';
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
      priority?: TaskPriority;
      durationMin?: number;
      durationMinutes?: number;
      dueDate?: string;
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

function isOptNullableNum(v: unknown): v is number | null | undefined {
  return v === undefined || v === null || isFiniteNumber(v);
}

function isOptPriority(v: unknown): v is TaskPriority | undefined {
  return v === undefined || (typeof v === 'string' && VALID_PRIORITIES.has(v));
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
    if (typeof text !== 'string' || typeof source !== 'string') return false;
    const trimmed = text.trim();
    if (trimmed.length < 1 || trimmed.length > MAX_QUICK_CAPTURE_CHARS) return false;
    return isOptPriority(Reflect.get(value, 'priority'))
      && isOptNum(Reflect.get(value, 'durationMin'))
      && isOptNum(Reflect.get(value, 'durationMinutes'))
      && isOptString(Reflect.get(value, 'dueDate'));
  }
  if (kind === 'water_add') {
    return isOptNum(Reflect.get(value, 'cups'))
      && isOptString(Reflect.get(value, 'dateKey'))
      && isOptString(Reflect.get(value, 'waterOpId'));
  }
  if (kind === 'med_confirm') {
    return isOptString(Reflect.get(value, 'medicationId'))
      && isOptString(Reflect.get(value, 'doseTime24'))
      && isOptString(Reflect.get(value, 'occurrenceKey'))
      && isOptBool(Reflect.get(value, 'undo'))
      && isOptNum(Reflect.get(value, 'tappedAtMs'))
      && isOptNullableNum(Reflect.get(value, 'earliestSafeDoseAtMs'));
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
    if (trimmed.length < 1 || trimmed.length > MAX_QUICK_CAPTURE_CHARS) return false;
    return isOptPriority(Reflect.get(value, 'priority'))
      && isOptNum(Reflect.get(value, 'durationMin'))
      && isOptNum(Reflect.get(value, 'durationMinutes'))
      && isOptString(Reflect.get(value, 'dueDate'));
  }
  if (kind !== 'toggle_task' && kind !== 'toggle_subtask' && kind !== 'toggle_habit') return false;
  if (typeof Reflect.get(value, 'completed') !== 'boolean') return false;
  return isOptString(Reflect.get(value, 'taskId'))
    && isOptString(Reflect.get(value, 'subtaskId'))
    && isOptString(Reflect.get(value, 'habitId'))
    && isOptNum(Reflect.get(value, 'timestampMs'));
}

export function resolveMedConfirmTapMs(entry: { tappedAtMs?: number; timestampMs: number }): number {
  return typeof entry.tappedAtMs === 'number' && Number.isFinite(entry.tappedAtMs) && entry.tappedAtMs > 0
    ? entry.tappedAtMs
    : entry.timestampMs;
}

/**
 * Locked `1B2` safety rule for widget/shortcut `med_confirm`:
 * returns `true` when `!undo`, `earliestSafeDoseAtMs > 0`, and `tappedAtMs < earliestSafeDoseAtMs`.
 */
export function isEarlyMedConfirmTap(entry: {
  undo?: boolean;
  tappedAtMs?: number;
  timestampMs: number;
  earliestSafeDoseAtMs?: number | null;
}): boolean {
  if (entry.undo) return false;
  const safeAt = entry.earliestSafeDoseAtMs;
  if (typeof safeAt !== 'number' || !Number.isFinite(safeAt) || safeAt <= 0) return false;
  return resolveMedConfirmTapMs(entry) < safeAt;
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

function validDuration(v?: number): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  const rounded = Math.round(v);
  return rounded >= 1 && rounded <= 480 ? rounded : undefined;
}

/** Builds an unplaced DayTask, preserving explicit priority/durationMin/durationMinutes and inline cues. */
export function buildQuickDayTask(
  actionId: string,
  rawTitle: string,
  timestampMs: number,
  todayIso: string,
  opts?: { priority?: TaskPriority; durationMin?: number; durationMinutes?: number; dueDate?: string },
): DayTask {
  const parsed = parseQuickCapture(rawTitle, todayIso);
  const title = (parsed.title || rawTitle.trim()).slice(0, MAX_QUICK_CAPTURE_CHARS);
  const safeSuffix = actionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  const durationMin = validDuration(opts?.durationMin) ?? validDuration(opts?.durationMinutes) ?? parsed.durationMin;
  const dueDate = opts?.dueDate?.trim() || parsed.dateIso;
  return {
    id: safeSuffix ? `t_w_${safeSuffix}` : newId(),
    title,
    emoji: localEventEmoji(title),
    completed: false,
    listId: DEFAULT_LISTS[0],
    priority: opts?.priority ?? parsed.priority ?? 'medium',
    scheduledDate: dueDate || todayIso,
    ...(dueDate ? { dueDate } : {}),
    ...(typeof durationMin === 'number' ? { durationMin } : {}),
    subtasks: [],
    createdAt: timestampMs,
    updatedAtMs: timestampMs,
  };
}
