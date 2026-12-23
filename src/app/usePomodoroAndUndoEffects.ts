import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import type {
  ActiveSanctuaryState,
  DailyRhythmPlan,
  LifeProfile,
  PomodoroState,
  PrayerTimeItem,
  QuietModeType,
  ResolvedHabitPlacement,
  ScheduleBlock,
  TaskSoundCategory,
} from '../types/dayrhythm';
import type { TimedDayTask } from '../engines/rhythm/dayTaskTimeline';
import type { SyncedRhythmPayload } from '../firebase';
import { triggerHapticWaveform } from '../engines/hapticsEngine';
import { createShakeUndoGate, isShakeUndoGesture } from './shakeUndoDebounce';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import { getPomodoroTickRemaining, setPomodoroTickRemaining } from './pomodoroTickStore';
import { completeFocusPomodoro } from '../engines/focus/focusSession';
import { useFocusSessionEffects } from './useFocusSessionEffects';

export interface UsePomodoroAndUndoEffectsParams {
  shakeUndoSecondsLeft: number;
  lastDeletedBlock: ScheduleBlock | null;
  pomodoro: PomodoroState;
  quietMode: QuietModeType;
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
  setShakeUndoSecondsLeft: React.Dispatch<React.SetStateAction<number>>;
  setOfflineBlocks: React.Dispatch<React.SetStateAction<ScheduleBlock[]>>;
  setLastDeletedBlock: React.Dispatch<React.SetStateAction<ScheduleBlock | null>>;
  setPomodoro: React.Dispatch<React.SetStateAction<PomodoroState>>;
  triggerTaskAlert: (
    title: string,
    category: TaskSoundCategory,
    options?: {
      bypassSanctuary?: boolean;
      privacyEmoji?: string;
      displayTitle?: string;
      sourceLabel?: string;
      description?: string;
    }
  ) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function usePomodoroAndUndoEffects(p: UsePomodoroAndUndoEffectsParams) {
  // Nothing shows the seconds, so the window closes once instead of ticking root state. A newer delete restarts it.
  useEffect(() => {
    if (p.shakeUndoSecondsLeft <= 0) return;
    const id = window.setTimeout(() => p.setShakeUndoSecondsLeft(0), p.shakeUndoSecondsLeft * 1000);
    return () => window.clearTimeout(id);
  }, [p.setShakeUndoSecondsLeft, p.shakeUndoSecondsLeft, p.lastDeletedBlock]);

  const shakeUndoGateRef = useRef(createShakeUndoGate());

  const handleTriggerShakeUndo = useCallback(() => {
    if (!p.lastDeletedBlock || p.shakeUndoSecondsLeft <= 0) return;
    if (!shakeUndoGateRef.current.tryAcquire()) return;
    const targetId = p.lastDeletedBlock.id;
    p.setOfflineBlocks((prev) => prev.map((b) => (b.id === targetId ? { ...b, deleted: false } : b)));
    p.setLastDeletedBlock(null);
    p.setShakeUndoSecondsLeft(0);
    triggerHapticWaveform('shake_undo');
    p.showToast(`تم استرجاع الحدث (${p.lastDeletedBlock.emojiPair})`);
  }, [p.lastDeletedBlock, p.setLastDeletedBlock, p.setOfflineBlocks, p.setShakeUndoSecondsLeft, p.shakeUndoSecondsLeft, p.showToast]);

  const shakeUndoActive = p.shakeUndoSecondsLeft > 0;
  const shakeUndoHandlerRef = useRef(handleTriggerShakeUndo);
  shakeUndoHandlerRef.current = handleTriggerShakeUndo;

  useEffect(() => {
    if (!shakeUndoActive || typeof window === 'undefined') return;
    const onMotion = (e: DeviceMotionEvent) => {
      if (isShakeUndoGesture(e.accelerationIncludingGravity)) shakeUndoHandlerRef.current();
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [shakeUndoActive]);

  const { focusController, recordFocusWriteBack, syncPomodoro } = useFocusSessionEffects({
    pomodoro: p.pomodoro,
    setPomodoro: p.setPomodoro,
    activeSanctuary: p.activeSanctuary,
    todayIso: p.todayIso,
    nowTickMin: p.nowTickMin,
    prayers: p.prayers,
    dailyRhythmPlan: p.dailyRhythmPlan,
    lifeProfile: p.lifeProfile,
    liveBlocks: p.liveBlocks,
    timedDayTasks: p.timedDayTasks,
    resolvedHabits: p.resolvedHabits,
    updateLifeProfileLocal: p.updateLifeProfileLocal,
    pushToTasksVaultImmediately: p.pushToTasksVaultImmediately,
    showToast: p.showToast,
  });

  const pomodoroRef = useRef(p.pomodoro);
  pomodoroRef.current = p.pomodoro;
  const remainingSecRef = useRef(p.pomodoro.remainingSeconds);
  const triggerTaskAlertRef = useRef(p.triggerTaskAlert);
  triggerTaskAlertRef.current = p.triggerTaskAlert;

  useEffect(() => {
    remainingSecRef.current = p.pomodoro.remainingSeconds;
    setPomodoroTickRemaining(p.pomodoro.remainingSeconds);
  }, [p.pomodoro]);

  useEffect(() => {
    if (!p.pomodoro.isRunning) return;
    const id = window.setInterval(() => {
      const cur = pomodoroRef.current;
      if (!cur.isRunning) return;
      const curRemaining = remainingSecRef.current;
      if (curRemaining > 1) {
        const nextRemaining = curRemaining - 1;
        remainingSecRef.current = nextRemaining;
        setPomodoroTickRemaining(nextRemaining);
        return;
      }

      const finishedPhase = cur.phase;
      if (cur.phase === 'focus') {
        const res = completeFocusPomodoro(cur, 0, 'completed', Date.now(), { transitionToBreak: true });
        p.setPomodoro(res.next);
        syncPomodoro(res.next);
        if (res.writeBack) recordFocusWriteBack(res.writeBack.block, res.writeBack.result);
      } else {
        const next: PomodoroState = {
          ...cur,
          phase: 'focus',
          remainingSeconds: cur.presetMinutes * 60,
          totalSeconds: cur.presetMinutes * 60,
          isRunning: false,
        };
        p.setPomodoro(next);
        syncPomodoro(next);
      }

      if (p.activeSanctuary.type !== 'prayer' && p.quietMode !== 'silent_all' && p.quietMode !== 'mute_audio') {
        triggerHapticWaveform('pomodoro');
      }
      if (finishedPhase === 'focus') {
        triggerTaskAlertRef.current('انتهت جلسة التركيز — حان وقت الاستراحة 5 دقائق', 'pomodoro', {
          privacyEmoji: '🍅',
          displayTitle: 'انتهت جلسة التركيز! حان وقت الاستراحة (5 د)',
          sourceLabel: 'مؤقت بومودورو',
          description: 'خذ نفساً عميقاً، تحرّك قليلاً أو اشرب كوب ماء قبل الدورة القادمة.',
        });
      } else {
        triggerTaskAlertRef.current('انتهت الاستراحة — جاهز لجلسة تركيز جديدة', 'pomodoro', {
          privacyEmoji: '🍅',
          displayTitle: 'انتهت الاستراحة! جاهز لجلسة تركيز جديدة',
          sourceLabel: 'مؤقت بومودورو',
          description: 'اضغط بدء التركيز عند استعدادك للدورة التالية.',
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [p.pomodoro.isRunning, p.quietMode, p.activeSanctuary.type, p.setPomodoro, recordFocusWriteBack, syncPomodoro]);

  // Android: schedule a native alarm for the running phase end so it rings with the WebView backgrounded.
  useEffect(() => {
    if (!p.pomodoro.isRunning) return;
    const native = getAndroidBridge();
    if (!native?.scheduleFocusAlarm) return;
    const isFocus = p.pomodoro.phase === 'focus';
    const title = isFocus ? '🍅 انتهت جلسة التركيز! حان وقت الاستراحة (5 د)' : '🍅 انتهت الاستراحة! جاهز لجلسة تركيز جديدة';
    const body = isFocus ? 'مؤقت بومودورو · خذ نفساً عميقاً قبل الدورة القادمة.' : 'مؤقت بومودورو';
    try {
      native.scheduleFocusAlarm(String(Date.now() + getPomodoroTickRemaining(pomodoroRef.current.remainingSeconds) * 1000), title, body, 5);
    } catch { /* ignore */ }
    return () => {
      try { native.cancelFocusAlarm?.(); } catch { /* ignore */ }
    };
  }, [p.pomodoro.isRunning, p.pomodoro.phase, p.pomodoro.focusSession?.endsAtMs]);

  return { handleTriggerShakeUndo, focusController };
}
