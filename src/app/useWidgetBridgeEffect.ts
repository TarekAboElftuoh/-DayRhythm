import { useEffect, useRef } from 'react';
import type {
  DailyRhythmPlan,
  DayTask,
  DayTaskStoreApi,
  DynamicHabit,
  PrayerTimeItem,
  ResolvedHabitPlacement,
  ScheduleBlock,
} from '../types/dayrhythm';
import { getAndroidBridge, type AndroidNativeBridge } from '../services/nativeBridgeTypes';
import { useAutoSunThemeEnabled } from './autoSunThemeStore';
import {
  buildWidgetSnapshot,
  widgetSnapshotSignature,
  type WidgetCapsuleLike,
} from './widgetSnapshotBuilder';

export const WIDGET_ACTION_RECEIPTS_KEY = 'dr.widgetActionReceipts';
const MAX_WIDGET_RECEIPTS = 200;

export interface PendingWidgetAction {
  actionId: string;
  kind: 'toggle_task' | 'toggle_subtask' | 'toggle_habit';
  taskId?: string;
  subtaskId?: string;
  habitId?: string;
  completed: boolean;
  timestampMs?: number;
}

function isPendingWidgetAction(value: unknown): value is PendingWidgetAction {
  if (!value || typeof value !== 'object') return false;
  if (!('actionId' in value) || !('kind' in value) || !('completed' in value)) return false;
  const { actionId, kind, completed } = value;
  if (typeof actionId !== 'string' || !actionId.trim() || typeof completed !== 'boolean') return false;
  if (kind !== 'toggle_task' && kind !== 'toggle_subtask' && kind !== 'toggle_habit') return false;
  if ('taskId' in value && value.taskId !== undefined && typeof value.taskId !== 'string') return false;
  if ('subtaskId' in value && value.subtaskId !== undefined && typeof value.subtaskId !== 'string') return false;
  if ('habitId' in value && value.habitId !== undefined && typeof value.habitId !== 'string') return false;
  if ('timestampMs' in value && value.timestampMs !== undefined && (typeof value.timestampMs !== 'number' || !Number.isFinite(value.timestampMs))) {
    return false;
  }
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
  habits: readonly DynamicHabit[];
  toggleHabitToday: (habitId: string) => void;
  todayIso: string;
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

    if (entry.kind === 'toggle_task' && entry.taskId) {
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

export interface WidgetBridgeStepDeps extends DrainWidgetActionsDeps {
  bridge: Pick<AndroidNativeBridge, 'consumePendingWidgetActions' | 'ackWidgetAction' | 'syncWidgetSnapshot'>;
  sunMode: boolean;
  autoSun: boolean;
  timeZone: string;
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: Pick<DailyRhythmPlan, 'bedtimeMin' | 'bedtimeAbsMin' | 'sunriseMin' | 'maghribMin'>;
  resolvedHabits: ResolvedHabitPlacement[];
  liveBlocks: ScheduleBlock[];
  capsuleTimerState?: WidgetCapsuleLike | null;
  lastPushedSigRef: { current: string };
  nowMs?: number;
}

export function syncWidgetBridgeStep(deps: WidgetBridgeStepDeps): { drained: number; applied: number; pushed: boolean } {
  // Drain-before-push guard: apply queued widget mutations before pushing any snapshot.
  const { drained, applied } = drainPendingWidgetActions(deps);
  if (applied > 0) return { drained, applied, pushed: false };

  const snapshot = buildWidgetSnapshot({
    nowMs: deps.nowMs, todayIso: deps.todayIso, timeZone: deps.timeZone, sunMode: deps.sunMode, autoSun: deps.autoSun,
    prayers: deps.prayers, dailyRhythmPlan: deps.dailyRhythmPlan, tasks: deps.tasks,
    resolvedHabits: deps.resolvedHabits, liveBlocks: deps.liveBlocks, capsuleTimerState: deps.capsuleTimerState,
  });
  const sig = widgetSnapshotSignature(snapshot);
  if (sig === deps.lastPushedSigRef.current) return { drained, applied, pushed: false };
  deps.lastPushedSigRef.current = sig;
  try {
    deps.bridge.syncWidgetSnapshot?.(JSON.stringify(snapshot));
  } catch {
    // non-Android or bridge unavailable
  }
  return { drained, applied, pushed: true };
}

export interface UseWidgetBridgeEffectParams {
  sunMode: boolean;
  todayIso: string;
  timeZone: string;
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  dayTasks: DayTaskStoreApi;
  habits: DynamicHabit[];
  resolvedHabits: ResolvedHabitPlacement[];
  liveBlocks: ScheduleBlock[];
  capsuleTimerState: WidgetCapsuleLike;
  handleToggleHabitToday: (habitId: string) => void;
  nowTickMin: number;
}

export function useWidgetBridgeEffect(p: UseWidgetBridgeEffectParams): void {
  const autoSun = useAutoSunThemeEnabled();
  const lastPushedSigRef = useRef('');
  const latestRef = useRef({ ...p, autoSun });
  latestRef.current = { ...p, autoSun };

  const drainAndPush = () => {
    const bridge = getAndroidBridge();
    if (!bridge) return;
    const cur = latestRef.current;
    syncWidgetBridgeStep({
      bridge, tasks: cur.dayTasks.tasks, patchTask: cur.dayTasks.patch,
      habits: cur.habits, toggleHabitToday: cur.handleToggleHabitToday,
      todayIso: cur.todayIso, timeZone: cur.timeZone, sunMode: cur.sunMode, autoSun: cur.autoSun,
      prayers: cur.prayers, dailyRhythmPlan: cur.dailyRhythmPlan,
      resolvedHabits: cur.resolvedHabits, liveBlocks: cur.liveBlocks,
      capsuleTimerState: cur.capsuleTimerState, lastPushedSigRef,
    });
  };

  useEffect(() => {
    drainAndPush();
  }, [
    p.sunMode, autoSun, p.todayIso, p.timeZone, p.prayers, p.dailyRhythmPlan,
    p.dayTasks.tasks, p.habits, p.resolvedHabits, p.liveBlocks, p.capsuleTimerState, p.nowTickMin,
  ]);

  useEffect(() => {
    const onWidgetActions = () => { drainAndPush(); };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') drainAndPush();
    };
    window.addEventListener('dayrhythm:widget-actions', onWidgetActions);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('dayrhythm:widget-actions', onWidgetActions);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}
