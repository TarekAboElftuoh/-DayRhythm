import { useCallback, useMemo } from 'react';
import type React from 'react';
import type {
  ActiveSanctuaryState,
  FocusBlockRef,
  FocusBlockResult,
  FocusOutcome,
  LifeProfile,
  PomodoroState,
  PrayerTimeItem,
} from '../types/dayrhythm';
import { sendEntity } from '../services/spircClient';
import { getPomodoroTickRemaining } from './pomodoroTickStore';
import { getMinuteTick } from './stores/clockStore';
import type { FocusBlockOption } from '../engines/focus/focusBlocks';
import { checkFocusSanctuaryConflict, isBlockingFocusSanctuary } from '../engines/focus/focusSanctuary';
import {
  completeFocusPomodoro,
  extendFocusPomodoro,
  FREE_FOCUS_TITLE_AR,
  normalizeDailyCycles,
  pauseFocusPomodoro,
  resumeFocusPomodoro,
  startFocusPomodoro,
  updateFinishedFocusOutcome,
} from '../engines/focus/focusSession';
import { closeOpenFocus, resumeShortened } from '../engines/focus/focusTransitions';
import { markManualStop } from '../engines/focus/manualStop';
import { toggleAutoStartFocusBlock } from '../engines/focus/focusNativeActions';
import type { FocusIdleReturnPromptState } from '../engines/focus/focusIdlePresence';

export interface FocusController {
  blocks: FocusBlockOption[];
  dateKey: string;
  prayers: PrayerTimeItem[];
  lifeProfile: LifeProfile;
  bedtimeMin: number;
  wakeMin: number;
  activeSanctuary: ActiveSanctuaryState;
  startFocus: (block: FocusBlockOption | null, plannedMinutes: number) => void;
  toggleRun: (selectedBlock: FocusBlockOption | null) => void;
  /** Resumes the paused session with only this many minutes left. */
  resumeShort: (minutes: number) => void;
  extend5: () => void;
  completeFocus: (outcome?: FocusOutcome) => void;
  setFinishedOutcome: (outcome: FocusOutcome) => void;
  resetFocus: () => void;
  selectPreset: (minutes: 25 | 50 | 5) => void;
  toggleAutoStart: (blockId: string) => void;
  toggleLongBreak: () => void;
  idleReturnPrompt?: FocusIdleReturnPromptState | null;
  resumeFromIdle?: () => void;
  keepPausedFromIdle?: () => void;
}

export interface UseFocusActionsParams {
  blocks: FocusBlockOption[];
  dateKey: string;
  prayers: PrayerTimeItem[];
  lifeProfile: LifeProfile;
  bedtimeMin: number;
  wakeMin: number;
  activeSanctuary: ActiveSanctuaryState;
  pomodoroRef: React.MutableRefObject<PomodoroState>;
  sanctuaryRef: React.MutableRefObject<ActiveSanctuaryState>;
  setPomodoro: React.Dispatch<React.SetStateAction<PomodoroState>>;
  syncPomodoro: (next: PomodoroState) => void;
  recordFocusWriteBack: (block: FocusBlockRef, result: FocusBlockResult) => void;
  updateLifeProfileLocal: (updater: (prev: LifeProfile) => LifeProfile) => LifeProfile;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  onSessionStarted?: (sessionId: string | undefined) => void;
  onManualTransition?: () => void;
  idleReturnPrompt?: FocusIdleReturnPromptState | null;
  resumeFromIdle?: () => void;
  keepPausedFromIdle?: () => void;
}

export function useFocusActions(p: UseFocusActionsParams): FocusController {
  const { setPomodoro, syncPomodoro, recordFocusWriteBack, updateLifeProfileLocal, showToast, onSessionStarted, onManualTransition } = p;

  const startFocus = useCallback((block: FocusBlockOption | null, plannedMinutes: number) => {
    const cur = normalizeDailyCycles(p.pomodoroRef.current, p.dateKey);
    const closed = closeOpenFocus(cur, cur.isRunning ? getPomodoroTickRemaining(cur.remainingSeconds) : cur.remainingSeconds, Date.now());
    const next = startFocusPomodoro(cur, {
      title: block ? block.title : FREE_FOCUS_TITLE_AR,
      plannedMinutes,
      block: block ? { blockId: block.blockId, dateKey: block.dateKey } : undefined,
      nowMs: Date.now(),
    });
    onSessionStarted?.(next.focusSession?.id);
    setPomodoro(next);
    syncPomodoro(next);
    if (closed) recordFocusWriteBack(closed.block, closed.result);
  }, [p.pomodoroRef, p.dateKey, onSessionStarted, setPomodoro, syncPomodoro, recordFocusWriteBack]);

  const resumeShort = useCallback((minutes: number) => {
    const next = resumeShortened(p.pomodoroRef.current, minutes, Date.now());
    if (next === p.pomodoroRef.current) return;
    onManualTransition?.();
    setPomodoro(next);
    syncPomodoro(next);
  }, [p.pomodoroRef, onManualTransition, setPomodoro, syncPomodoro]);

  const toggleRun = useCallback((selectedBlock: FocusBlockOption | null) => {
    const cur = p.pomodoroRef.current;
    const rem = cur.isRunning ? getPomodoroTickRemaining(cur.remainingSeconds) : cur.remainingSeconds;
    if (cur.isRunning) {
      const next = markManualStop(cur, pauseFocusPomodoro(cur, rem, Date.now()), Date.now());
      onManualTransition?.();
      setPomodoro(next);
      syncPomodoro(next);
      return;
    }
    if (cur.phase === 'focus' && isBlockingFocusSanctuary(p.sanctuaryRef.current.type)) {
      showToast(`وقت ${p.sanctuaryRef.current.labelAr} نشط الآن`, 'warning');
      return;
    }
    const startingNew = cur.phase === 'focus' && (!cur.focusSession || cur.focusSession.phase === 'finished');
    const next = resumeFocusPomodoro(cur, rem, Date.now(), selectedBlock
      ? { title: selectedBlock.title, block: { blockId: selectedBlock.blockId, dateKey: selectedBlock.dateKey } }
      : { title: FREE_FOCUS_TITLE_AR });
    if (startingNew) onSessionStarted?.(next.focusSession?.id);
    else onManualTransition?.();
    setPomodoro(next);
    syncPomodoro(next);
  }, [p.pomodoroRef, p.sanctuaryRef, onSessionStarted, onManualTransition, setPomodoro, syncPomodoro, showToast]);

  const extend5 = useCallback(() => {
    const cur = p.pomodoroRef.current;
    const rem = cur.isRunning ? getPomodoroTickRemaining(cur.remainingSeconds) : cur.remainingSeconds;
    if (cur.phase === 'focus') {
      const conflict = checkFocusSanctuaryConflict({
        startMin: getMinuteTick(),
        plannedMinutes: Math.max(1, Math.ceil(rem / 60)) + 5,
        dateKey: p.dateKey,
        prayers: p.prayers,
        prayerProfile: p.lifeProfile,
        bedtimeMin: p.bedtimeMin,
        wakeMin: p.wakeMin,
        ignoreCurrent: !isBlockingFocusSanctuary(p.sanctuaryRef.current.type),
      });
      if (conflict) {
        showToast(`لا يمكن التمديد 5 دقائق — يتعارض مع ${conflict.labelAr}`, 'warning');
        return;
      }
    }
    const next = extendFocusPomodoro(cur, rem, 5, Date.now());
    setPomodoro(next);
    syncPomodoro(next);
  }, [p.pomodoroRef, p.dateKey, p.prayers, p.lifeProfile, p.bedtimeMin, p.wakeMin, p.sanctuaryRef, setPomodoro, syncPomodoro, showToast]);

  const completeFocus = useCallback((outcome?: FocusOutcome) => {
    const cur = p.pomodoroRef.current;
    const rem = cur.isRunning ? getPomodoroTickRemaining(cur.remainingSeconds) : cur.remainingSeconds;
    const res = completeFocusPomodoro(cur, rem, outcome, Date.now(), {
      todayIso: p.dateKey,
      longBreakEnabled: p.lifeProfile.focusLongBreakEnabled,
      longBreakMinutes: p.lifeProfile.focusLongBreakMinutes,
      longBreakEvery: p.lifeProfile.focusLongBreakEvery,
    });
    onManualTransition?.();
    const next = markManualStop(cur, res.next, Date.now());
    setPomodoro(next);
    syncPomodoro(next);
    if (res.writeBack) recordFocusWriteBack(res.writeBack.block, res.writeBack.result);
  }, [p.pomodoroRef, p.dateKey, p.lifeProfile.focusLongBreakEnabled, p.lifeProfile.focusLongBreakMinutes, p.lifeProfile.focusLongBreakEvery, onManualTransition, setPomodoro, syncPomodoro, recordFocusWriteBack]);

  const setFinishedOutcome = useCallback((outcome: FocusOutcome) => {
    const cur = p.pomodoroRef.current;
    // Carry the live seconds so picking an outcome never rewinds a running break.
    const remainingSeconds = cur.isRunning ? getPomodoroTickRemaining(cur.remainingSeconds) : cur.remainingSeconds;
    const res = updateFinishedFocusOutcome({ ...cur, remainingSeconds }, outcome, Date.now(), p.dateKey);
    setPomodoro(res.next);
    syncPomodoro(res.next);
    if (res.writeBack) recordFocusWriteBack(res.writeBack.block, res.writeBack.result);
  }, [p.pomodoroRef, p.dateKey, setPomodoro, syncPomodoro, recordFocusWriteBack]);

  const resetFocus = useCallback(() => {
    const cur = p.pomodoroRef.current;
    const focusMin = cur.presetMinutes === 50 ? 50 : 25;
    const sec = cur.phase === 'break' ? 300 : focusMin * 60;
    const next = markManualStop(cur, { ...cur, presetMinutes: focusMin, remainingSeconds: sec, totalSeconds: sec, isRunning: false, endsAtMs: null, focusSession: null }, Date.now());
    onManualTransition?.();
    setPomodoro(next);
    syncPomodoro(next);
  }, [p.pomodoroRef, onManualTransition, setPomodoro, syncPomodoro]);

  const selectPreset = useCallback((minutes: 25 | 50 | 5) => {
    const cur = p.pomodoroRef.current;
    const next = markManualStop(cur, {
      ...cur,
      phase: minutes === 5 ? 'break' : 'focus',
      presetMinutes: minutes === 5 ? (cur.presetMinutes === 50 ? 50 : 25) : minutes,
      remainingSeconds: minutes * 60,
      totalSeconds: minutes * 60,
      isRunning: false,
      endsAtMs: null,
      focusSession: null,
    }, Date.now());
    onManualTransition?.();
    setPomodoro(next);
    syncPomodoro(next);
  }, [p.pomodoroRef, onManualTransition, setPomodoro, syncPomodoro]);

  const toggleAutoStart = useCallback((blockId: string) => {
    const nextProfile = updateLifeProfileLocal((prev) => toggleAutoStartFocusBlock(prev, blockId));
    sendEntity('setting', 'lifeProfile', { value: nextProfile });
  }, [updateLifeProfileLocal]);

  const toggleLongBreak = useCallback(() => {
    const nextProfile = updateLifeProfileLocal((prev) => ({
      ...prev,
      focusLongBreakEnabled: !prev.focusLongBreakEnabled,
      focusLongBreakMinutes: prev.focusLongBreakMinutes ?? 15,
      focusLongBreakEvery: prev.focusLongBreakEvery ?? 4,
    }));
    sendEntity('setting', 'lifeProfile', { value: nextProfile });
  }, [updateLifeProfileLocal]);

  return useMemo(
    () => ({
      blocks: p.blocks, dateKey: p.dateKey, prayers: p.prayers,
      lifeProfile: p.lifeProfile, bedtimeMin: p.bedtimeMin, wakeMin: p.wakeMin,
      activeSanctuary: p.activeSanctuary, startFocus, toggleRun, resumeShort, extend5,
      completeFocus, setFinishedOutcome, resetFocus, selectPreset, toggleAutoStart, toggleLongBreak,
      idleReturnPrompt: p.idleReturnPrompt, resumeFromIdle: p.resumeFromIdle, keepPausedFromIdle: p.keepPausedFromIdle,
    }),
    [p.blocks, p.dateKey, p.prayers, p.lifeProfile, p.bedtimeMin, p.wakeMin, p.activeSanctuary, startFocus, toggleRun, resumeShort, extend5, completeFocus, setFinishedOutcome, resetFocus, selectPreset, toggleAutoStart, toggleLongBreak, p.idleReturnPrompt, p.resumeFromIdle, p.keepPausedFromIdle]
  );
}
