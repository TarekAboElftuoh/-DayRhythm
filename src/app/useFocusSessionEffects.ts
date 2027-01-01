import { useCallback, useEffect, useMemo, useRef } from 'react';
import type React from 'react';
import type {
  ActiveSanctuaryState,
  DailyRhythmPlan,
  FocusBlockRef,
  FocusBlockResult,
  LifeProfile,
  PomodoroState,
  PrayerTimeItem,
  ResolvedHabitPlacement,
  ScheduleBlock,
} from '../types/dayrhythm';
import type { TimedDayTask } from '../engines/rhythm/dayTaskTimeline';
import type { SyncedRhythmPayload } from '../firebase';
import { sendEntity } from '../services/spircClient';
import { getWindowsWebView } from '../services/nativeBridgeTypes';
import { getPomodoroTickRemaining, setPomodoroTickState } from './pomodoroTickStore';
import { savePomodoroLocal } from './pomodoroStorage';
import { collectTodayFocusBlocks } from '../engines/focus/focusBlocks';
import { checkFocusSanctuaryConflict, isBlockingFocusSanctuary } from '../engines/focus/focusSanctuary';
import { getMinuteTick } from './stores/clockStore';
import { remainingAtSanctuaryStart } from '../engines/focus/focusTransitions';
import { normalizeDailyCycles, pauseFocusPomodoro } from '../engines/focus/focusSession';
import {
  applyFocusBlockWriteBack,
  applyNativeFocusAction,
  NATIVE_FOCUS_ACTION_EVENT,
  parseNativeFocusAction,
} from '../engines/focus/focusNativeActions';
import { useFocusActions, type FocusController } from './useFocusActions';
import { useFocusIdlePresence } from './useFocusIdlePresence';
import type { UseFocusAutoStartParams } from './useFocusAutoStart';

export type { FocusController };

export interface UseFocusSessionEffectsParams {
  pomodoro: PomodoroState;
  setPomodoro: React.Dispatch<React.SetStateAction<PomodoroState>>;
  activeSanctuary: ActiveSanctuaryState;
  todayIso: string;
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  lifeProfile: LifeProfile;
  liveBlocks: ScheduleBlock[];
  timedDayTasks?: TimedDayTask[];
  resolvedHabits?: ResolvedHabitPlacement[];
  updateLifeProfileLocal: (updater: (prev: LifeProfile) => LifeProfile) => LifeProfile;
  pushToTasksVaultImmediately: (overrides?: Partial<SyncedRhythmPayload>) => Promise<void>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useFocusSessionEffects(p: UseFocusSessionEffectsParams): {
  focusController: FocusController;
  recordFocusWriteBack: (block: FocusBlockRef, result: FocusBlockResult) => void;
  syncPomodoro: (next: PomodoroState) => void;
  focusAutoStart: Omit<UseFocusAutoStartParams, 'nowTickMin'>;
} {
  const pomodoroRef = useRef(p.pomodoro);
  pomodoroRef.current = p.pomodoro;
  const sanctuaryRef = useRef(p.activeSanctuary);
  sanctuaryRef.current = p.activeSanctuary;
  const handledActionIdsRef = useRef<Set<string>>(new Set());

  const syncPomodoro = useCallback((next: PomodoroState) => {
    setPomodoroTickState(next);
    savePomodoroLocal(next);
    sendEntity('timer', 'pomodoro', next);
    void p.pushToTasksVaultImmediately({ pomodoro: next });
  }, [p.pushToTasksVaultImmediately]);

  // Decision #12: reset focus cycle counter daily when todayIso rolls over.
  useEffect(() => {
    const cur = pomodoroRef.current;
    const normalized = normalizeDailyCycles(cur, p.todayIso);
    if (normalized === cur) return;
    p.setPomodoro(normalized);
    syncPomodoro(normalized);
  }, [p.todayIso, p.setPomodoro, syncPomodoro]);

  const recordFocusWriteBack = useCallback((block: FocusBlockRef, result: FocusBlockResult) => {
    const nextProfile = p.updateLifeProfileLocal((prev) => applyFocusBlockWriteBack(prev, block, result));
    sendEntity('setting', 'lifeProfile', { value: nextProfile });
  }, [p.updateLifeProfileLocal]);

  const idlePresence = useFocusIdlePresence({
    pomodoro: p.pomodoro,
    pomodoroRef,
    sanctuaryRef,
    setPomodoro: p.setPomodoro,
    syncPomodoro,
    showToast: p.showToast,
  });

  const blocks = useMemo(
    () =>
      collectTodayFocusBlocks({
        dateKey: p.todayIso,
        liveBlocks: p.liveBlocks,
        timedDayTasks: p.timedDayTasks,
        resolvedHabits: p.resolvedHabits,
        autoStartFocusBlockIds: p.lifeProfile.autoStartFocusBlockIds,
        focusBlockResults: p.lifeProfile.focusBlockResults,
      }),
    [p.todayIso, p.liveBlocks, p.timedDayTasks, p.resolvedHabits, p.lifeProfile.autoStartFocusBlockIds, p.lifeProfile.focusBlockResults]
  );

  // D2: Quietly pause/yield active focus session when a prayer or sleep sanctuary begins.
  useEffect(() => {
    if (!isBlockingFocusSanctuary(p.activeSanctuary.type)) return;
    const cur = pomodoroRef.current;
    if (!cur.isRunning || cur.phase !== 'focus') return;
    const live = getPomodoroTickRemaining(cur.remainingSeconds);
    if (live <= 0) return; // Already over: the clock completes it.
    const nowMs = Date.now();
    const rem = remainingAtSanctuaryStart(cur, live, {
      nowMs, nowMin: getMinuteTick(), dateKey: p.todayIso, prayers: p.prayers,
      prayerProfile: p.lifeProfile, bedtimeMin: p.dailyRhythmPlan.bedtimeMin, wakeMin: p.dailyRhythmPlan.dayStartMin,
    });
    const next = pauseFocusPomodoro(cur, rem, nowMs);
    p.setPomodoro(next);
    syncPomodoro(next);
    p.showToast(`تم إيقاف التركيز مؤقتاً احتراماً لـ ${p.activeSanctuary.labelAr}`, 'info');
    // A session that starts running during the silence (another device, a widget) is paused too.
  }, [p.pomodoro.isRunning, p.pomodoro.phase, p.activeSanctuary.type, p.activeSanctuary.labelAr, p.setPomodoro, syncPomodoro, p.showToast]);

  // Inbound focus quick actions from Android Live Alert (1B1) and Windows Desktop Capsule (1C1).
  useEffect(() => {
    const handleRawAction = (raw: unknown) => {
      const action = parseNativeFocusAction(raw);
      if (!action || handledActionIdsRef.current.has(action.actionId)) return;
      const cur = pomodoroRef.current;
      const wasIdle = !cur.focusSession || cur.focusSession.phase === 'finished';
      // A toggle during a break starts a new session, although the clock is running.
      const startsOrResumes = action.action === 'focus_resume' || (action.action === 'focus_toggle' && (!cur.isRunning || wasIdle));
      if (startsOrResumes && isBlockingFocusSanctuary(sanctuaryRef.current.type)) {
        p.showToast(`لا يمكن بدء أو استئناف التركيز أثناء ${sanctuaryRef.current.labelAr}`, 'warning');
        return;
      }
      const rem = cur.isRunning ? getPomodoroTickRemaining(cur.remainingSeconds) : cur.remainingSeconds;
      if (action.action === 'focus_extend_5' && cur.phase === 'focus') {
        const conflict = checkFocusSanctuaryConflict({
          startMin: getMinuteTick(), plannedMinutes: Math.max(1, Math.ceil(rem / 60)) + 5,
          dateKey: p.todayIso, prayers: p.prayers, prayerProfile: p.lifeProfile,
          bedtimeMin: p.dailyRhythmPlan.bedtimeMin, wakeMin: p.dailyRhythmPlan.dayStartMin,
          ignoreCurrent: !isBlockingFocusSanctuary(sanctuaryRef.current.type),
        });
        if (conflict) {
          p.showToast(`لا يمكن التمديد 5 دقائق — يتعارض مع ${conflict.labelAr}`, 'warning');
          return;
        }
      }
      const res = applyNativeFocusAction(cur, action, rem, Date.now(), {
        todayIso: p.todayIso,
        longBreakEnabled: p.lifeProfile.focusLongBreakEnabled,
        longBreakMinutes: p.lifeProfile.focusLongBreakMinutes,
        longBreakEvery: p.lifeProfile.focusLongBreakEvery,
      });
      if (!res.matched) return;
      handledActionIdsRef.current.add(action.actionId);
      if (handledActionIdsRef.current.size > 200) {
        const first = handledActionIdsRef.current.values().next().value;
        if (first) handledActionIdsRef.current.delete(first);
      }
      if (wasIdle && res.next.focusSession?.phase === 'running') idlePresence.markPcSessionStarted(res.next.focusSession.id);
      else idlePresence.clearIdlePrompt();
      p.setPomodoro(res.next);
      syncPomodoro(res.next);
      if (res.writeBack) recordFocusWriteBack(res.writeBack.block, res.writeBack.result);
    };

    const onCustomEvent = (ev: Event) => handleRawAction((ev as CustomEvent<unknown>).detail);
    const onWebViewMessage = (ev: { data: unknown }) => {
      let data: unknown = ev.data;
      if (typeof data === 'string') {
        try { data = JSON.parse(data); } catch { return; }
      }
      handleRawAction(data);
    };
    window.addEventListener(NATIVE_FOCUS_ACTION_EVENT, onCustomEvent);
    const wv = getWindowsWebView();
    wv?.addEventListener?.('message', onWebViewMessage);
    return () => {
      window.removeEventListener(NATIVE_FOCUS_ACTION_EVENT, onCustomEvent);
      wv?.removeEventListener?.('message', onWebViewMessage);
    };
  }, [p.setPomodoro, syncPomodoro, recordFocusWriteBack, p.showToast]);

  const focusController = useFocusActions({
    blocks, dateKey: p.todayIso, prayers: p.prayers,
    lifeProfile: p.lifeProfile, bedtimeMin: p.dailyRhythmPlan.bedtimeMin,
    wakeMin: p.dailyRhythmPlan.dayStartMin ?? p.dailyRhythmPlan.wakeMin, activeSanctuary: p.activeSanctuary,
    pomodoroRef, sanctuaryRef, setPomodoro: p.setPomodoro, syncPomodoro,
    recordFocusWriteBack, updateLifeProfileLocal: p.updateLifeProfileLocal, showToast: p.showToast,
    onSessionStarted: idlePresence.markPcSessionStarted,
    onManualTransition: idlePresence.clearIdlePrompt,
    idleReturnPrompt: idlePresence.idleReturnPrompt,
    resumeFromIdle: idlePresence.resumeFromIdle,
    keepPausedFromIdle: idlePresence.keepPausedFromIdle,
  });

  // Runs every minute in AppMinuteEffects.
  const focusAutoStart = {
    blocks, activeSanctuaryType: p.activeSanctuary.type, todayIso: p.todayIso, prayers: p.prayers, lifeProfile: p.lifeProfile,
    bedtimeMin: p.dailyRhythmPlan.bedtimeMin, wakeMin: p.dailyRhythmPlan.dayStartMin ?? p.dailyRhythmPlan.wakeMin, pomodoroRef,
    markPcSessionStarted: idlePresence.markPcSessionStarted, setPomodoro: p.setPomodoro, syncPomodoro, recordFocusWriteBack, showToast: p.showToast,
  };

  return { focusController, recordFocusWriteBack, syncPomodoro, focusAutoStart };
}
