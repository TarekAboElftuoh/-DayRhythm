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
import { collectTodayFocusBlocks, findAutoStartCandidate, focusResultKey, selectFocusPickerBlocks } from '../engines/focus/focusBlocks';
import { checkFocusSanctuaryConflict, isBlockingFocusSanctuary } from '../engines/focus/focusSanctuary';
import { pauseFocusPomodoro, startFocusPomodoro } from '../engines/focus/focusSession';
import {
  applyFocusBlockWriteBack,
  applyNativeFocusAction,
  NATIVE_FOCUS_ACTION_EVENT,
  parseNativeFocusAction,
} from '../engines/focus/focusNativeActions';
import { useFocusActions, type FocusController } from './useFocusActions';
import { useFocusIdlePresence } from './useFocusIdlePresence';

export type { FocusController };

export interface UseFocusSessionEffectsParams {
  pomodoro: PomodoroState;
  setPomodoro: React.Dispatch<React.SetStateAction<PomodoroState>>;
  activeSanctuary: ActiveSanctuaryState;
  todayIso: string;
  nowTickMin: number;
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
} {
  const pomodoroRef = useRef(p.pomodoro);
  pomodoroRef.current = p.pomodoro;
  const sanctuaryRef = useRef(p.activeSanctuary);
  sanctuaryRef.current = p.activeSanctuary;
  const handledActionIdsRef = useRef<Set<string>>(new Set());
  const autoStartedKeysRef = useRef<Set<string>>(new Set());

  const syncPomodoro = useCallback((next: PomodoroState) => {
    setPomodoroTickState(next);
    sendEntity('timer', 'pomodoro', next);
    void p.pushToTasksVaultImmediately({ pomodoro: next });
  }, [p.pushToTasksVaultImmediately]);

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
    const rem = getPomodoroTickRemaining(cur.remainingSeconds);
    if (rem <= 0) return; // Already over: the clock completes it.
    const next = pauseFocusPomodoro(cur, rem, Date.now());
    p.setPomodoro(next);
    syncPomodoro(next);
    p.showToast(`تم إيقاف التركيز مؤقتاً احتراماً لـ ${p.activeSanctuary.labelAr}`, 'info');
  }, [p.activeSanctuary.type, p.activeSanctuary.labelAr, p.setPomodoro, syncPomodoro, p.showToast]);

  // Per-block optional auto-start at scheduled start when eligible (never during prayer/sleep sanctuary).
  useEffect(() => {
    const candidate = findAutoStartCandidate({
      blocks: selectFocusPickerBlocks(blocks),
      nowMin: p.nowTickMin,
      activeSanctuaryType: p.activeSanctuary.type,
      isRunning: pomodoroRef.current.isRunning,
      alreadyTriggeredKeys: autoStartedKeysRef.current,
    });
    if (!candidate) return;
    const conflict = checkFocusSanctuaryConflict({
      startMin: p.nowTickMin,
      plannedMinutes: candidate.durationMin,
      dateKey: p.todayIso,
      prayers: p.prayers,
      prayerProfile: p.lifeProfile,
      bedtimeMin: p.dailyRhythmPlan.bedtimeMin,
      wakeMin: p.dailyRhythmPlan.wakeMin,
    });
    if (conflict && !conflict.canShortenToFit) return;
    autoStartedKeysRef.current.add(focusResultKey(candidate.dateKey, candidate.blockId));
    const next = startFocusPomodoro(pomodoroRef.current, {
      title: candidate.title,
      plannedMinutes: conflict ? conflict.shortenedMinutes : candidate.durationMin,
      block: { blockId: candidate.blockId, dateKey: candidate.dateKey },
      nowMs: Date.now(),
    });
    idlePresence.markPcSessionStarted(next.focusSession?.id);
    p.setPomodoro(next);
    syncPomodoro(next);
    p.showToast(`بدأ التركيز تلقائياً: ${candidate.title}`, 'info');
  }, [blocks, p.nowTickMin, p.activeSanctuary.type, p.todayIso, p.prayers, p.lifeProfile, p.dailyRhythmPlan.bedtimeMin, p.dailyRhythmPlan.wakeMin, idlePresence.markPcSessionStarted, p.setPomodoro, syncPomodoro, p.showToast]);

  // Inbound focus quick actions from Android Live Alert (1B1) and Windows Desktop Capsule (1C1).
  useEffect(() => {
    const handleRawAction = (raw: unknown) => {
      const action = parseNativeFocusAction(raw);
      if (!action || handledActionIdsRef.current.has(action.actionId)) return;
      const cur = pomodoroRef.current;
      const startsOrResumes = action.action === 'focus_resume' || (action.action === 'focus_toggle' && !cur.isRunning);
      if (startsOrResumes && isBlockingFocusSanctuary(sanctuaryRef.current.type)) {
        p.showToast(`لا يمكن بدء أو استئناف التركيز أثناء ${sanctuaryRef.current.labelAr}`, 'warning');
        return;
      }
      const rem = cur.isRunning ? getPomodoroTickRemaining(cur.remainingSeconds) : cur.remainingSeconds;
      const wasIdle = !cur.focusSession || cur.focusSession.phase === 'finished';
      const res = applyNativeFocusAction(cur, action, rem, Date.now());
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
    blocks, nowMin: p.nowTickMin, dateKey: p.todayIso, prayers: p.prayers,
    lifeProfile: p.lifeProfile, bedtimeMin: p.dailyRhythmPlan.bedtimeMin,
    wakeMin: p.dailyRhythmPlan.wakeMin, activeSanctuary: p.activeSanctuary,
    pomodoroRef, sanctuaryRef, setPomodoro: p.setPomodoro, syncPomodoro,
    recordFocusWriteBack, updateLifeProfileLocal: p.updateLifeProfileLocal, showToast: p.showToast,
    onSessionStarted: idlePresence.markPcSessionStarted,
    onManualTransition: idlePresence.clearIdlePrompt,
    idleReturnPrompt: idlePresence.idleReturnPrompt,
    resumeFromIdle: idlePresence.resumeFromIdle,
    keepPausedFromIdle: idlePresence.keepPausedFromIdle,
  });

  return { focusController, recordFocusWriteBack, syncPomodoro };
}
