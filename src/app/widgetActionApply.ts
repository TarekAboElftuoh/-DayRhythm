import type { DayTask, DynamicHabit } from '../types/dayrhythm';
import {
  MED_EARLY_CONFIRM_EVENT,
  type AndroidNativeBridge,
  type MedConfirmEarlyPromptDetail,
  type QuickActionSource,
} from '../services/nativeBridgeTypes';
import {
  WIDGET_ACTION_RECEIPTS_KEY,
  buildQuickDayTask,
  isEarlyMedConfirmTap,
  isPendingWidgetAction,
  isWaveTwoQuickAction,
  readWidgetActionReceipts,
  recordWidgetActionReceipt,
  resolveMedConfirmTapMs,
  type PendingWidgetAction,
  type UnifiedQuickAction,
} from './widgetActionValidation';

export {
  WIDGET_ACTION_RECEIPTS_KEY,
  buildQuickDayTask,
  isEarlyMedConfirmTap,
  isPendingWidgetAction,
  isWaveTwoQuickAction,
  readWidgetActionReceipts,
  recordWidgetActionReceipt,
  resolveMedConfirmTapMs,
  type PendingWidgetAction,
  type UnifiedQuickAction,
};

export type QuickActionApplyStatus = 'applied' | 'noop' | 'routed' | 'deferred';

export interface UnifiedQuickActionDeps {
  tasks?: readonly DayTask[];
  patchTask?: (id: string, changes: Partial<DayTask>) => void;
  upsertTask?: (task: DayTask) => void;
  habits?: readonly DynamicHabit[];
  toggleHabitToday?: (habitId: string) => void;
  todayIso: string;
  logWaterCup?: (opts?: { waterOpId?: string; dateKey?: string; requirePersistence?: boolean; cups?: number; source?: QuickActionSource }) => boolean | void;
  confirmMedication?: (opts: { medicationId?: string; doseTime24?: string; occurrenceKey?: string; undo?: boolean; atMs: number; tappedAtMs: number }) => boolean | void;
  /**
   * Required early-dose confirmation hook (`1B2` safety):
   * called instead of `confirmMedication` whenever `earliestSafeDoseAtMs > 0 && tappedAtMs < earliestSafeDoseAtMs`.
   */
  requireEarlyDoseConfirm?: (detail: MedConfirmEarlyPromptDetail) => boolean | void;
  toggleFocus?: (opts: { actionId: string; sessionId?: string; atMs: number }) => boolean | void;
  toggleQuiet?: (opts: { enabled?: boolean; minutes?: number; atMs: number }) => boolean | void;
}

type TimelineKey = 'tasks' | 'patchTask' | 'habits' | 'toggleHabitToday';

/** The widget drain edits tasks and habits, so it must receive them. */
export interface DrainWidgetActionsDeps extends Omit<UnifiedQuickActionDeps, TimelineKey>, Required<Pick<UnifiedQuickActionDeps, TimelineKey>> {
  bridge: Pick<AndroidNativeBridge, 'consumePendingWidgetActions' | 'ackWidgetAction'>;
}

/**
 * Applies a unified quick action and reports whether it mutated state (`applied`),
 * matched existing state (`noop`), routed to explicit UI confirmation (`routed`),
 * or could not be applied yet (`deferred` — MUST NOT be acknowledged).
 */
export function applyUnifiedQuickActionWithStatus(
  entry: UnifiedQuickAction,
  deps: UnifiedQuickActionDeps,
): QuickActionApplyStatus {
  if (entry.kind === 'add_task' || entry.kind === 'capture_task') {
    if (!deps.upsertTask) return 'deferred';
    const raw = entry.kind === 'capture_task' ? entry.text : entry.title;
    const task = buildQuickDayTask(entry.actionId, raw, entry.timestampMs, deps.todayIso, {
      priority: entry.priority,
      durationMin: entry.durationMin,
      durationMinutes: entry.durationMinutes,
      dueDate: entry.dueDate,
    });
    if (deps.tasks?.some((t) => t.id === task.id && !t.deleted)) return 'noop';
    deps.upsertTask(task);
    return 'applied';
  }
  if (entry.kind === 'water_add') {
    if (!deps.logWaterCup) return 'deferred';
    const ok = deps.logWaterCup({
      waterOpId: entry.waterOpId || entry.actionId,
      dateKey: entry.dateKey ?? deps.todayIso,
      requirePersistence: true,
      cups: entry.cups,
      source: entry.source,
    }) === true;
    return ok ? 'applied' : 'deferred';
  }
  if (entry.kind === 'med_confirm') {
    const tappedAtMs = resolveMedConfirmTapMs(entry);
    const safeAt = entry.earliestSafeDoseAtMs;
    if (typeof safeAt === 'number' && isEarlyMedConfirmTap(entry)) {
      const detail: MedConfirmEarlyPromptDetail = {
        actionId: entry.actionId,
        medicationId: entry.medicationId,
        doseTime24: entry.doseTime24,
        occurrenceKey: entry.occurrenceKey,
        tappedAtMs,
        earliestSafeDoseAtMs: safeAt,
        source: entry.source,
      };
      if (deps.requireEarlyDoseConfirm) {
        return deps.requireEarlyDoseConfirm(detail) === false ? 'deferred' : 'routed';
      }
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent(MED_EARLY_CONFIRM_EVENT, { detail }));
        return 'routed';
      }
      return 'deferred';
    }
    if (!deps.confirmMedication) return 'deferred';
    const ok = deps.confirmMedication({
      medicationId: entry.medicationId,
      doseTime24: entry.doseTime24,
      occurrenceKey: entry.occurrenceKey,
      undo: entry.undo,
      atMs: tappedAtMs,
      tappedAtMs,
    }) !== false;
    return ok ? 'applied' : 'deferred';
  }
  if (entry.kind === 'focus_toggle') {
    if (!deps.toggleFocus) return 'deferred';
    return deps.toggleFocus({ actionId: entry.actionId, sessionId: entry.sessionId, atMs: entry.timestampMs }) !== false ? 'applied' : 'deferred';
  }
  if (entry.kind === 'quiet_toggle') {
    if (!deps.toggleQuiet) return 'deferred';
    return deps.toggleQuiet({ enabled: entry.enabled, minutes: entry.minutes, atMs: entry.timestampMs }) !== false ? 'applied' : 'deferred';
  }
  if (entry.kind === 'toggle_task' && entry.taskId) {
    const task = deps.tasks?.find((t) => t.id === entry.taskId && !t.deleted);
    if (task && deps.patchTask && task.completed !== entry.completed) {
      deps.patchTask(task.id, { completed: entry.completed });
      return 'applied';
    }
    return 'noop';
  }
  if (entry.kind === 'toggle_subtask' && entry.taskId && entry.subtaskId) {
    const task = deps.tasks?.find((t) => t.id === entry.taskId && !t.deleted);
    const sub = task?.subtasks.find((s) => s.id === entry.subtaskId);
    if (task && deps.patchTask && sub && sub.done !== entry.completed) {
      const atMs = entry.timestampMs ?? Date.now();
      deps.patchTask(task.id, {
        subtasks: task.subtasks.map((s) =>
          s.id === entry.subtaskId ? { ...s, done: entry.completed, completedAt: entry.completed ? atMs : undefined } : s
        ),
      });
      return 'applied';
    }
    return 'noop';
  }
  if (entry.kind === 'toggle_habit' && entry.habitId) {
    const entryDate = (entry as { dateKey?: string }).dateKey;
    if (entryDate && entryDate !== deps.todayIso) return 'noop';
    const habit = deps.habits?.find((h) => h.id === entry.habitId);
    if (habit && deps.toggleHabitToday && habit.completedDates.includes(deps.todayIso) !== entry.completed) {
      deps.toggleHabitToday(habit.id);
      return 'applied';
    }
    return 'noop';
  }
  return 'noop';
}

export function applyUnifiedQuickAction(entry: UnifiedQuickAction, deps: UnifiedQuickActionDeps): boolean {
  return applyUnifiedQuickActionWithStatus(entry, deps) === 'applied';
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
    const status = applyUnifiedQuickActionWithStatus(entry, deps);
    // Apply-before-ack guard: never acknowledge or record receipts for unapplied/deferred actions.
    if (status === 'deferred') continue;
    if (status === 'applied') applied += 1;
    receipts.add(entry.actionId);
    recordWidgetActionReceipt(entry.actionId);
    try { deps.bridge.ackWidgetAction?.(entry.actionId); } catch { /* ignore */ }
    drained += 1;
  }
  return { drained, applied };
}
