import type { PomodoroState } from '../../types/dayrhythm';
import { completeFocusPomodoro, type FocusCompletionTransition, type FocusCycleOptions } from './focusSession';

export interface PomodoroExpiry {
  next: PomodoroState;
  writeBack: FocusCompletionTransition['writeBack'];
  finished: 'focus' | 'break';
  endedAtMs: number;
}

function idleAfterBreak(state: PomodoroState): PomodoroState {
  const seconds = state.presetMinutes * 60;
  return { ...state, phase: 'focus', remainingSeconds: seconds, totalSeconds: seconds, isRunning: false, endsAtMs: null };
}

/** Settles a phase that ended at `endsAtMs`; results keep that time, not the wake-up time. */
export function settleExpiredPomodoro(state: PomodoroState, endsAtMs: number, nowMs: number, opts?: FocusCycleOptions): PomodoroExpiry {
  if (state.phase === 'break') {
    return { next: idleAfterBreak(state), writeBack: null, finished: 'break', endedAtMs: endsAtMs };
  }
  const done = completeFocusPomodoro(state, 0, 'completed', endsAtMs, { ...opts, transitionToBreak: true });
  const breakEndsAtMs = done.next.endsAtMs ?? endsAtMs;
  // An automatic finish only outranks the state it came from, so a pause or early finish elsewhere still wins.
  const session = done.next.focusSession;
  const next = session && state.focusSession
    ? { ...done.next, focusSession: { ...session, updatedAtMs: state.focusSession.updatedAtMs + 1 } }
    : done.next;
  if (breakEndsAtMs > nowMs) return { next, writeBack: done.writeBack, finished: 'focus', endedAtMs: endsAtMs };
  return { next: idleAfterBreak(next), writeBack: done.writeBack, finished: 'break', endedAtMs: breakEndsAtMs };
}
