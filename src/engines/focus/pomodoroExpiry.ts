import type { PomodoroState } from '../../types/dayrhythm';
import { completeFocusPomodoro, type FocusCompletionTransition } from './focusSession';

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

/** Settles a phase that ended at `endsAtMs`, stamped with that time so a late wake-up never outranks another device. */
export function settleExpiredPomodoro(state: PomodoroState, endsAtMs: number, nowMs: number): PomodoroExpiry {
  if (state.phase === 'break') {
    return { next: idleAfterBreak(state), writeBack: null, finished: 'break', endedAtMs: endsAtMs };
  }
  const done = completeFocusPomodoro(state, 0, 'completed', endsAtMs, { transitionToBreak: true });
  const breakEndsAtMs = done.next.endsAtMs ?? endsAtMs;
  if (breakEndsAtMs > nowMs) return { next: done.next, writeBack: done.writeBack, finished: 'focus', endedAtMs: endsAtMs };
  return { next: idleAfterBreak(done.next), writeBack: done.writeBack, finished: 'break', endedAtMs: breakEndsAtMs };
}
