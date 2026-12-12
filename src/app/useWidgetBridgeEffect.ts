import { useEffect, useRef } from 'react';
import type {
  DailyRhythmPlan,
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
import {
  WIDGET_ACTION_RECEIPTS_KEY,
  drainPendingWidgetActions,
  isPendingWidgetAction,
  readWidgetActionReceipts,
  recordWidgetActionReceipt,
  type DrainWidgetActionsDeps,
  type PendingWidgetAction,
} from './widgetActionApply';

export {
  WIDGET_ACTION_RECEIPTS_KEY,
  drainPendingWidgetActions,
  isPendingWidgetAction,
  readWidgetActionReceipts,
  recordWidgetActionReceipt,
  type DrainWidgetActionsDeps,
  type PendingWidgetAction,
};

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
  if (typeof deps.bridge.syncWidgetSnapshot !== 'function') {
    return { drained, applied, pushed: false };
  }
  try {
    deps.bridge.syncWidgetSnapshot(JSON.stringify(snapshot));
    deps.lastPushedSigRef.current = sig;
    return { drained, applied, pushed: true };
  } catch {
    return { drained, applied, pushed: false };
  }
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
      bridge, tasks: cur.dayTasks.tasks, patchTask: cur.dayTasks.patch, upsertTask: cur.dayTasks.upsert,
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
