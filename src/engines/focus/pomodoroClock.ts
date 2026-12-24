import type { PomodoroState } from '../../types/dayrhythm';

/** Wall-clock end of the running phase. A finished session's end belongs to focus, never to the break. */
export function pomodoroEndsAtMs(state: PomodoroState): number | null {
  if (!state.isRunning) return null;
  if (state.phase === 'focus' && state.focusSession?.phase === 'running' && state.focusSession.endsAtMs) {
    return state.focusSession.endsAtMs;
  }
  return state.endsAtMs ?? null;
}

export function secondsUntil(endsAtMs: number, totalSeconds: number, nowMs: number): number {
  const left = Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
  return totalSeconds > 0 ? Math.min(totalSeconds, left) : left;
}

export function livePomodoroRemaining(state: PomodoroState, nowMs: number): number {
  const endsAtMs = pomodoroEndsAtMs(state);
  return endsAtMs === null ? state.remainingSeconds : secondsUntil(endsAtMs, state.totalSeconds, nowMs);
}
