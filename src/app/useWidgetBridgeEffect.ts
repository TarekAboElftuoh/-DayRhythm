import { medDateFromAlert } from '../engines/rhythm/medDayContext';
import type { TimedDayTask } from '../engines/rhythm/dayTaskTimeline';
import { useEffect, useRef } from 'react';
import type {
  DailyRhythmPlan,
  DayTaskStoreApi,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  PrayerTimeItem,
  ResolvedHabitPlacement,
  ScheduleBlock,
  TravelState,
} from '../types/dayrhythm';
import type { HabitPause } from '../types/rhythm/waveOne';
import { getAndroidBridge, type AndroidNativeBridge } from '../services/nativeBridgeTypes';
import { NATIVE_FOCUS_ACTION_EVENT } from '../engines/focus/focusNativeActions';
import type { LogWaterCupOptions } from './useHydrationHandlers';
import { useAutoSunThemeEnabled } from './autoSunThemeStore';
import { routeEarlyDoseConfirmation } from './quickActionAlarmPolicy';
import { QUIET_TOGGLE_EVENT } from './useQuietSanctuary';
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
  dailyRhythmPlan: Pick<DailyRhythmPlan, 'bedtimeMin' | 'bedtimeAbsMin' | 'sunriseMin' | 'maghribMin'>
    & Partial<Pick<DailyRhythmPlan, 'isFastingToday' | 'dayStartMin' | 'todaySuhoorStartMin'>>
    & { habitPause?: HabitPause };
  resolvedHabits: ResolvedHabitPlacement[];
  timedTasks?: readonly TimedDayTask[];
  liveBlocks: ScheduleBlock[];
  capsuleTimerState?: WidgetCapsuleLike | null;
  hydration?: { count: number; goal: number; dateIso?: string } | null;
  medications?: readonly MedicationItem[];
  lifeProfile?: LifeProfile;
  travelState?: TravelState;
  lastPushedSigRef: { current: string };
  nowMs?: number;
}

export function syncWidgetBridgeStep(deps: WidgetBridgeStepDeps): { drained: number; applied: number; pushed: boolean } {
  // Drain-before-push guard: apply queued widget mutations before pushing any snapshot.
  const { drained, applied } = drainPendingWidgetActions(deps);
  if (applied > 0) return { drained, applied, pushed: false };

  const snapshot = buildWidgetSnapshot({
    nowMs: deps.nowMs, todayIso: deps.todayIso, timeZone: deps.timeZone, sunMode: deps.sunMode, autoSun: deps.autoSun,
    prayers: deps.prayers, dailyRhythmPlan: deps.dailyRhythmPlan, tasks: deps.tasks, timedTasks: deps.timedTasks,
    resolvedHabits: deps.resolvedHabits, liveBlocks: deps.liveBlocks, capsuleTimerState: deps.capsuleTimerState,
    hydration: deps.hydration, medications: deps.medications, lifeProfile: deps.lifeProfile, travelState: deps.travelState,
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
  /** Today's scheduled tasks, without the ones waiting in the tray. */
  timedTasks?: readonly TimedDayTask[];
  habits: DynamicHabit[];
  resolvedHabits: ResolvedHabitPlacement[];
  liveBlocks: ScheduleBlock[];
  capsuleTimerState: WidgetCapsuleLike;
  handleToggleHabitToday: (habitId: string) => void;
  nowTickMin: number;
  hydrationToday?: HydrationDayLog;
  hydrationLoaded?: boolean;
  medications?: MedicationItem[];
  lifeProfile?: LifeProfile;
  travelState?: TravelState;
  nextMedicationQuick?: { id: string; name: string; doseTime24?: string; timeLabel?: string } | null;
  handleLogWaterCup?: (opts?: LogWaterCupOptions) => boolean | void;
  handleToggleMedication?: (medId: string, doseTime?: string, opts?: { fromRemote?: boolean; ensureTaken?: boolean; dateIso?: string; atMs?: number }) => void;
  onToggleQuiet?: (opts: { enabled?: boolean; minutes?: number; atMs: number }) => boolean | void;
  showToast?: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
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
    const hydration = cur.hydrationToday
      ? { count: cur.hydrationToday.cupsLogged, goal: cur.hydrationToday.targetCups, dateIso: cur.hydrationToday.dateKey || cur.todayIso }
      : null;
    syncWidgetBridgeStep({
      bridge, tasks: cur.dayTasks.tasks, timedTasks: cur.timedTasks, patchTask: cur.dayTasks.patch, upsertTask: cur.dayTasks.upsert,
      habits: cur.habits, toggleHabitToday: cur.handleToggleHabitToday,
      todayIso: cur.todayIso, timeZone: cur.timeZone, sunMode: cur.sunMode, autoSun: cur.autoSun,
      prayers: cur.prayers, dailyRhythmPlan: cur.dailyRhythmPlan,
      resolvedHabits: cur.resolvedHabits, liveBlocks: cur.liveBlocks,
      capsuleTimerState: cur.capsuleTimerState, hydration,
      medications: cur.medications, lifeProfile: cur.lifeProfile, travelState: cur.travelState,
      logWaterCup: cur.handleLogWaterCup
        ? (opts) => (cur.hydrationLoaded === false ? false : cur.handleLogWaterCup?.(opts) === true)
        : undefined,
      confirmMedication: cur.handleToggleMedication
        ? ({ medicationId, doseTime24, occurrenceKey, undo, tappedAtMs }) => {
            const targetId = medicationId || cur.nextMedicationQuick?.id;
            if (!targetId) return false;
            cur.handleToggleMedication?.(targetId, doseTime24 || cur.nextMedicationQuick?.doseTime24, {
              ensureTaken: !undo,
              dateIso: medDateFromAlert({ occurrenceKey }) ?? cur.todayIso,
              atMs: tappedAtMs,
            });
            return true;
          }
        : undefined,
      requireEarlyDoseConfirm: (detail) =>
        routeEarlyDoseConfirmation(detail, cur.showToast ?? (() => {}), cur.timeZone),
      toggleFocus: ({ actionId, sessionId }) => {
        window.dispatchEvent(new CustomEvent(NATIVE_FOCUS_ACTION_EVENT, {
          detail: { action: 'focus_toggle', actionId, sessionId: sessionId ?? '' },
        }));
        return true;
      },
      toggleQuiet: cur.onToggleQuiet
        ?? ((opts) => { window.dispatchEvent(new CustomEvent(QUIET_TOGGLE_EVENT, { detail: opts })); return true; }),
      lastPushedSigRef,
    });
  };

  useEffect(() => {
    drainAndPush();
  }, [
    p.sunMode, autoSun, p.todayIso, p.timeZone, p.prayers, p.dailyRhythmPlan,
    p.dayTasks.tasks, p.habits, p.resolvedHabits, p.liveBlocks, p.capsuleTimerState, p.nowTickMin,
    p.hydrationToday, p.hydrationLoaded, p.medications, p.lifeProfile, p.travelState,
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
