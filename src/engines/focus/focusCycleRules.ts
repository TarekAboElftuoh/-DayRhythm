import type { FocusBlockRef, FocusBlockResult, FocusOutcome, FocusSession, PomodoroState } from '../../types/dayrhythm';
import { getDateIsoInTimeZone } from '../prayerEngine';
import { focusResultKey } from './focusBlocks';

export const DEFAULT_LONG_BREAK_MIN = 15;
export const DEFAULT_LONG_BREAK_EVERY = 4;
export const FULL_CYCLE_RATIO = 0.8;

export interface FocusCycleOptions {
  todayIso?: string;
  transitionToBreak?: boolean;
  longBreakEnabled?: boolean;
  longBreakMinutes?: number;
  longBreakEvery?: number;
}

/** Decision #12: resets completedCycles to 0 when the local date rolls over. */
export function normalizeDailyCycles(state: PomodoroState, todayIso?: string): PomodoroState {
  if (!todayIso) return state;
  if (!state.cyclesDateKey) return { ...state, cyclesDateKey: todayIso };
  if (state.cyclesDateKey === todayIso) return state;
  return { ...state, completedCycles: 0, cyclesDateKey: todayIso };
}

/** Decision #11: unified outcome for both notification "تم" and in-app "إنهاء" (>= 80% = full cycle). */
export function resolveFocusOutcome(
  remainingSeconds: number,
  totalSeconds: number,
  explicitOutcome?: FocusOutcome,
): FocusOutcome {
  if (explicitOutcome) return explicitOutcome;
  if (remainingSeconds <= 0) return 'completed';
  const total = Math.max(1, totalSeconds);
  const spent = Math.max(0, total - Math.max(0, remainingSeconds));
  return spent / total >= FULL_CYCLE_RATIO ? 'completed' : 'partial';
}

/** Decision #12: 5 min normal break, or optional long break (default 15 min every 4 cycles). */
export function resolveBreakSeconds(completedCycles: number, opts?: FocusCycleOptions): number {
  if (!opts?.longBreakEnabled || completedCycles <= 0) return 300;
  const every = Math.max(2, Math.min(8, Math.round(opts.longBreakEvery ?? DEFAULT_LONG_BREAK_EVERY)));
  if (completedCycles % every !== 0) return 300;
  const mins = Math.max(5, Math.min(60, Math.round(opts.longBreakMinutes ?? DEFAULT_LONG_BREAK_MIN)));
  return mins * 60;
}

/** Builds history write-back for both block-linked sessions and free focus sessions (when elapsed > 0). */
export function buildFocusWriteBack(
  session: FocusSession | null,
  actualMinutes: number,
  outcome: FocusOutcome,
  completedAtMs: number,
  todayIso?: string,
): { block: FocusBlockRef; key: string; result: FocusBlockResult } | null {
  if (!session) return null;
  const block: FocusBlockRef | null = session.block
    ? session.block
    : actualMinutes > 0
      ? { blockId: `free:${session.id}`, dateKey: todayIso || getDateIsoInTimeZone('Africa/Cairo', new Date(completedAtMs)) }
      : null;
  if (!block) return null;
  return {
    block,
    key: focusResultKey(block.dateKey, block.blockId),
    result: { sessionId: session.id, actualMinutes, outcome, completedAtMs },
  };
}
