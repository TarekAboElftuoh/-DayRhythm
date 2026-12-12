import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { ActiveSanctuaryState, PomodoroState } from '../types/dayrhythm';
import { getWindowsWebView } from '../services/nativeBridgeTypes';
import { isMobileDevice } from '../services/platform';
import { getPomodoroTickRemaining } from './pomodoroTickStore';
import { isBlockingFocusSanctuary } from '../engines/focus/focusSanctuary';
import { resumeFocusPomodoro } from '../engines/focus/focusSession';
import {
  applyPresenceToPcFocus,
  parseWindowsPresenceEvent,
  WINDOWS_PRESENCE_EVENT,
  type FocusIdleGap,
  type FocusIdleReturnPromptState,
} from '../engines/focus/focusIdlePresence';

export interface UseFocusIdlePresenceParams {
  pomodoro: PomodoroState;
  pomodoroRef: React.MutableRefObject<PomodoroState>;
  sanctuaryRef: React.MutableRefObject<ActiveSanctuaryState>;
  setPomodoro: React.Dispatch<React.SetStateAction<PomodoroState>>;
  syncPomodoro: (next: PomodoroState) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useFocusIdlePresence(p: UseFocusIdlePresenceParams) {
  const { setPomodoro, syncPomodoro, showToast } = p;
  const pcStartedSessionIdsRef = useRef<Set<string>>(new Set());
  const activeGapRef = useRef<FocusIdleGap | null>(null);
  const [idleReturnPrompt, setIdleReturnPrompt] = useState<FocusIdleReturnPromptState | null>(null);

  const clearIdlePrompt = useCallback(() => {
    activeGapRef.current = null;
    setIdleReturnPrompt(null);
  }, []);

  const markPcSessionStarted = useCallback((sessionId: string | undefined) => {
    if (!sessionId || isMobileDevice()) return;
    pcStartedSessionIdsRef.current.add(sessionId);
    if (pcStartedSessionIdsRef.current.size > 40) {
      const oldest = pcStartedSessionIdsRef.current.values().next().value;
      if (oldest) pcStartedSessionIdsRef.current.delete(oldest);
    }
    clearIdlePrompt();
  }, [clearIdlePrompt]);

  // Drop stale gap/prompt whenever the session finishes, changes, or resumes elsewhere.
  useEffect(() => {
    const session = p.pomodoro.focusSession;
    const gap = activeGapRef.current;
    if (gap && (!session || session.id !== gap.sessionId || session.phase !== 'paused' || p.pomodoro.isRunning)) {
      activeGapRef.current = null;
    }
    setIdleReturnPrompt((cur) => {
      if (!cur) return null;
      if (!session || session.id !== cur.sessionId || session.phase !== 'paused' || p.pomodoro.isRunning) {
        return null;
      }
      return cur;
    });
  }, [p.pomodoro.isRunning, p.pomodoro.focusSession?.id, p.pomodoro.focusSession?.phase]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePresence = (raw: unknown) => {
      const event = parseWindowsPresenceEvent(raw);
      if (!event) return;
      const cur = p.pomodoroRef.current;
      const rem = cur.isRunning ? getPomodoroTickRemaining(cur.remainingSeconds) : cur.remainingSeconds;
      const transition = applyPresenceToPcFocus({
        pomodoro: cur,
        currentRemainingSeconds: rem,
        event,
        pcStartedSessionIds: pcStartedSessionIdsRef.current,
        activeGap: activeGapRef.current,
        nowMs: Date.now(),
      });
      if (transition.kind === 'pause') {
        activeGapRef.current = transition.gap;
        setIdleReturnPrompt(null);
        setPomodoro(transition.next);
        syncPomodoro(transition.next);
      } else if (transition.kind === 'update_gap') {
        activeGapRef.current = transition.gap;
      } else if (transition.kind === 'return') {
        activeGapRef.current = null;
        setIdleReturnPrompt(transition.prompt);
      }
    };

    const onCustomEvent = (ev: Event) => handlePresence((ev as CustomEvent<unknown>).detail);
    const onWebViewMessage = (ev: { data: unknown }) => handlePresence(ev.data);
    window.addEventListener(WINDOWS_PRESENCE_EVENT, onCustomEvent);
    const wv = getWindowsWebView();
    wv?.addEventListener?.('message', onWebViewMessage);
    return () => {
      window.removeEventListener(WINDOWS_PRESENCE_EVENT, onCustomEvent);
      wv?.removeEventListener?.('message', onWebViewMessage);
    };
  }, [p.pomodoroRef, setPomodoro, syncPomodoro]);

  const resumeFromIdle = useCallback(() => {
    const cur = p.pomodoroRef.current;
    clearIdlePrompt();
    if (cur.isRunning || cur.phase !== 'focus' || cur.focusSession?.phase !== 'paused') return;
    if (isBlockingFocusSanctuary(p.sanctuaryRef.current.type)) {
      showToast(`وقت ${p.sanctuaryRef.current.labelAr} نشط الآن`, 'warning');
      return;
    }
    const next = resumeFocusPomodoro(cur, cur.remainingSeconds, Date.now());
    setPomodoro(next);
    syncPomodoro(next);
  }, [p.pomodoroRef, p.sanctuaryRef, clearIdlePrompt, setPomodoro, syncPomodoro, showToast]);

  const keepPausedFromIdle = useCallback(() => {
    clearIdlePrompt();
  }, [clearIdlePrompt]);

  return {
    idleReturnPrompt,
    resumeFromIdle,
    keepPausedFromIdle,
    markPcSessionStarted,
    clearIdlePrompt,
  };
}
