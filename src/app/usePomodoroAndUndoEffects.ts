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
import { getPomodoroTickRemaining, runPomodoroClock, setPomodoroTickState } from './pomodoroTickStore';
import { pomodoroEndsAtMs } from '../engines/focus/pomodoroClock';
import { settleExpiredPomodoro } from '../engines/focus/pomodoroExpiry';
import { useFocusSessionEffects } from './useFocusSessionEffects';
import { answerFocusAlert, focusAlertKey, runningBreakAlertKey } from './focusAlerts';

export interface UsePomodoroAndUndoEffectsParams {
  shakeUndoSecondsLeft: number;
  lastDeletedBlock: ScheduleBlock | null;
  pomodoro: PomodoroState;
  quietMode: QuietModeType;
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
      occurrenceKey?: string;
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

  const { focusController, recordFocusWriteBack, syncPomodoro, focusAutoStart } = useFocusSessionEffects({
    pomodoro: p.pomodoro,
    setPomodoro: p.setPomodoro,
    activeSanctuary: p.activeSanctuary,
    todayIso: p.todayIso,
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
  const triggerTaskAlertRef = useRef(p.triggerTaskAlert);
  triggerTaskAlertRef.current = p.triggerTaskAlert;
  const alertGateRef = useRef({ sanctuary: p.activeSanctuary.type, quiet: p.quietMode });
  alertGateRef.current = { sanctuary: p.activeSanctuary.type, quiet: p.quietMode };

  const expiryRef = useRef({ syncPomodoro, recordFocusWriteBack });
  expiryRef.current = { syncPomodoro, recordFocusWriteBack };

  useEffect(() => {
    setPomodoroTickState(p.pomodoro);
    if (!p.pomodoro.isRunning) return;
    return runPomodoroClock((endsAtMs) => {
      const cur = pomodoroRef.current;
      if (!cur.isRunning) return;
      const res = settleExpiredPomodoro(cur, endsAtMs, Date.now(), {
        todayIso: p.todayIso,
        longBreakEnabled: p.lifeProfile.focusLongBreakEnabled,
        longBreakMinutes: p.lifeProfile.focusLongBreakMinutes,
        longBreakEvery: p.lifeProfile.focusLongBreakEvery,
      });
      pomodoroRef.current = res.next;
      p.setPomodoro(res.next);
      expiryRef.current.syncPomodoro(res.next);
      if (res.writeBack) expiryRef.current.recordFocusWriteBack(res.writeBack.block, res.writeBack.result);

      // A late catch-up stays quiet if it is old news or the Android alarm already rang.
      const lateMs = Date.now() - res.endedAtMs;
      if (lateMs > 600_000 || (lateMs > 5_000 && getAndroidBridge()?.scheduleFocusAlarm)) return;
      const finishedPhase = res.finished;
      const { sanctuary, quiet } = alertGateRef.current;

      if (sanctuary !== 'prayer' && quiet !== 'silent_all' && quiet !== 'mute_audio') {
        triggerHapticWaveform('pomodoro');
      }
      const alertKey = { occurrenceKey: focusAlertKey(res.endedAtMs) }; // one end, one key
      if (finishedPhase === 'focus') {
        const breakMin = Math.max(1, Math.round(res.next.totalSeconds / 60));
        triggerTaskAlertRef.current(`انتهت جلسة التركيز — حان وقت الاستراحة ${breakMin} دقائق`, 'pomodoro', {
          ...alertKey, privacyEmoji: '🍅',
          displayTitle: `انتهت جلسة التركيز! حان وقت الاستراحة (${breakMin} د)`,
          sourceLabel: 'مؤقت بومودورو',
          description: 'خذ نفساً عميقاً، تحرّك قليلاً أو اشرب كوب ماء قبل الدورة القادمة.',
        });
      } else {
        triggerTaskAlertRef.current('انتهت الاستراحة — جاهز لجلسة تركيز جديدة', 'pomodoro', {
          ...alertKey, privacyEmoji: '🍅',
          displayTitle: 'انتهت الاستراحة! جاهز لجلسة تركيز جديدة',
          sourceLabel: 'مؤقت بومودورو',
          description: 'اضغط بدء التركيز عند استعدادك للدورة التالية.',
        });
      }
    });
  }, [p.pomodoro, p.setPomodoro]);

  // A break stopped here or on another device, or run out, takes its "focus ended" alert with it.
  const breakKey = runningBreakAlertKey(p.pomodoro);
  const breakKeyRef = useRef(breakKey);
  useEffect(() => {
    const before = breakKeyRef.current;
    breakKeyRef.current = breakKey;
    if (before && before !== breakKey) answerFocusAlert(before);
  }, [breakKey]);

  // Android: schedule a native alarm for the running phase end so it rings with the WebView backgrounded.
  useEffect(() => {
    if (!p.pomodoro.isRunning) return;
    const native = getAndroidBridge();
    if (!native?.scheduleFocusAlarm) return;
    const isFocus = p.pomodoro.phase === 'focus';
    const title = isFocus ? '🍅 انتهت جلسة التركيز! حان وقت الاستراحة (5 د)' : '🍅 انتهت الاستراحة! جاهز لجلسة تركيز جديدة';
    const body = isFocus ? 'مؤقت بومودورو · خذ نفساً عميقاً قبل الدورة القادمة.' : 'مؤقت بومودورو';
    try {
      const cur = pomodoroRef.current;
      const endsAtMs = pomodoroEndsAtMs(cur) ?? Date.now() + getPomodoroTickRemaining(cur.remainingSeconds) * 1000;
      if (endsAtMs <= Date.now()) return;
      native.scheduleFocusAlarm(String(endsAtMs), title, body, p.lifeProfile.defaultSnoozeMinutes || 5);
    } catch { /* ignore */ }
    return () => {
      try { native.cancelFocusAlarm?.(); } catch { /* ignore */ }
    };
  }, [p.pomodoro.isRunning, p.pomodoro.phase, pomodoroEndsAtMs(p.pomodoro), p.lifeProfile.defaultSnoozeMinutes]);

  return { handleTriggerShakeUndo, focusController, focusAutoStart };
}
