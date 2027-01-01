import type { PomodoroState } from '../../types/dayrhythm';

/** The newest thing a device knows about its timer: the session's edit, or a manual stop that left no session. */
export const timerStampMs = (s: PomodoroState): number => Math.max(s.focusSession?.updatedAtMs ?? 0, s.stoppedAtMs ?? 0);

/**
 * Stamps a pause, finish or reset. A finished or dropped session carries no newer time of its own, so without this
 * another device kept its break running, and a late echo of the break restarted it here.
 */
export const markManualStop = (prev: PomodoroState, next: PomodoroState, nowMs: number): PomodoroState =>
  ({ ...next, stoppedAtMs: Math.max(Math.floor(nowMs), timerStampMs(prev) + 1) });
