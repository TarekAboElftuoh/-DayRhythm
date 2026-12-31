import type { PomodoroState, PrayerTimeItem } from '../../types/dayrhythm';
import type { PrayerWindowProfile } from '../prayer/prayerWindows';
import { sanctuaryMinutesIn } from './focusSanctuary';
import { completeFocusPomodoro, resumeFocusPomodoro, type FocusCompletionTransition } from './focusSession';

/** Before a new session replaces a paused one: the paused minutes are saved as a partial result. */
export function closeOpenFocus(prev: PomodoroState, remainingSeconds: number, nowMs: number): FocusCompletionTransition['writeBack'] {
  if (!prev.focusSession || prev.focusSession.phase === 'finished') return null;
  const { writeBack } = completeFocusPomodoro(prev, remainingSeconds, 'partial', nowMs);
  return writeBack && writeBack.result.actualMinutes > 0 ? writeBack : null;
}

/** Resumes a paused session with only `minutes` left. Same session, and the minutes already done stay counted. */
export function resumeShortened(prev: PomodoroState, minutes: number, nowMs: number): PomodoroState {
  const session = prev.focusSession;
  if (!session || session.phase !== 'paused') return prev;
  const left = Math.max(1, Math.round(minutes)) * 60;
  const spent = Math.max(0, prev.totalSeconds - prev.remainingSeconds);
  const totalSeconds = spent + left;
  return resumeFocusPomodoro({
    ...prev, remainingSeconds: left, totalSeconds,
    focusSession: { ...session, plannedMinutes: Math.max(session.elapsedMinutes + 1, Math.round(totalSeconds / 60)) },
  }, left, nowMs);
}

/**
 * Seconds left when a prayer or sleep pauses the session. A phone that slept through the start reports late,
 * so the time since the window opened is given back; it was never focus time.
 */
export function remainingAtSanctuaryStart(prev: PomodoroState, remainingSeconds: number, p: {
  nowMin: number; nowMs: number; dateKey: string; prayers: PrayerTimeItem[];
  prayerProfile: PrayerWindowProfile | undefined; bedtimeMin: number; wakeMin: number;
}): number {
  const minutesIn = sanctuaryMinutesIn(p);
  if (minutesIn < 2) return remainingSeconds;
  // Never more than what this run itself used up.
  const runSec = Math.max(0, Math.round((p.nowMs - (prev.focusSession?.updatedAtMs ?? p.nowMs)) / 1000));
  return Math.min(prev.totalSeconds, remainingSeconds + Math.min(minutesIn * 60, runSec));
}
