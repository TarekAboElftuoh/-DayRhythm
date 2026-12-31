import { useEffect, useRef } from 'react';
import type React from 'react';
import type { FocusBlockRef, FocusBlockResult, LifeProfile, PomodoroState, PrayerTimeItem, SanctuaryType } from '../types/dayrhythm';
import { findAutoStartCandidate, focusResultKey, selectFocusPickerBlocks, type FocusBlockOption } from '../engines/focus/focusBlocks';
import { checkFocusSanctuaryConflict } from '../engines/focus/focusSanctuary';
import { closeOpenFocus } from '../engines/focus/focusTransitions';
import { startFocusPomodoro } from '../engines/focus/focusSession';

export interface UseFocusAutoStartParams {
  nowTickMin: number;
  blocks: FocusBlockOption[];
  activeSanctuaryType: SanctuaryType;
  todayIso: string;
  prayers: PrayerTimeItem[];
  lifeProfile: LifeProfile;
  bedtimeMin: number;
  wakeMin: number;
  pomodoroRef: React.MutableRefObject<PomodoroState>;
  markPcSessionStarted: (sessionId: string | undefined) => void;
  setPomodoro: React.Dispatch<React.SetStateAction<PomodoroState>>;
  syncPomodoro: (next: PomodoroState) => void;
  recordFocusWriteBack: (block: FocusBlockRef, result: FocusBlockResult) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

/** Per-block optional auto-start at scheduled start when eligible (never during prayer/sleep sanctuary). */
export function useFocusAutoStart(p: UseFocusAutoStartParams): void {
  const {
    nowTickMin, blocks, activeSanctuaryType, todayIso, prayers, lifeProfile, bedtimeMin, wakeMin,
    pomodoroRef, markPcSessionStarted, setPomodoro, syncPomodoro, recordFocusWriteBack, showToast,
  } = p;
  const autoStartedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const candidate = findAutoStartCandidate({
      blocks: selectFocusPickerBlocks(blocks),
      nowMin: nowTickMin,
      activeSanctuaryType,
      // A running break gives way: it can cover a back-to-back block's whole start window.
      isRunning: pomodoroRef.current.isRunning && pomodoroRef.current.phase === 'focus',
      alreadyTriggeredKeys: autoStartedKeysRef.current,
    });
    if (!candidate) return;
    const conflict = checkFocusSanctuaryConflict({
      startMin: nowTickMin,
      plannedMinutes: candidate.durationMin,
      dateKey: todayIso,
      prayers,
      prayerProfile: lifeProfile,
      bedtimeMin,
      wakeMin,
    });
    if (conflict && !conflict.canShortenToFit) return;
    autoStartedKeysRef.current.add(focusResultKey(candidate.dateKey, candidate.blockId));
    const closed = closeOpenFocus(pomodoroRef.current, pomodoroRef.current.remainingSeconds, Date.now());
    const next = startFocusPomodoro(pomodoroRef.current, {
      title: candidate.title,
      plannedMinutes: conflict ? conflict.shortenedMinutes : candidate.durationMin,
      block: { blockId: candidate.blockId, dateKey: candidate.dateKey },
      nowMs: Date.now(),
    });
    markPcSessionStarted(next.focusSession?.id);
    setPomodoro(next);
    syncPomodoro(next);
    if (closed) recordFocusWriteBack(closed.block, closed.result);
    showToast(`بدأ التركيز تلقائياً: ${candidate.title}`, 'info');
  }, [
    blocks, nowTickMin, activeSanctuaryType, todayIso, prayers, lifeProfile, bedtimeMin, wakeMin,
    pomodoroRef, markPcSessionStarted, setPomodoro, syncPomodoro, recordFocusWriteBack, showToast,
  ]);
}
