import type { FocusBlockRef, FocusBlockResult, FocusOutcome, FocusSession, PomodoroState } from '../../types/dayrhythm';
import {
  buildFocusWriteBack,
  normalizeDailyCycles,
  resolveBreakSeconds,
  resolveFocusOutcome,
  type FocusCycleOptions,
} from './focusCycleRules';

export { normalizeDailyCycles, type FocusCycleOptions };

export const FREE_FOCUS_TITLE_AR = 'تركيز حر';

export interface FocusCompletionTransition {
  next: PomodoroState;
  writeBack: { block: FocusBlockRef; key: string; result: FocusBlockResult } | null;
}

function safeNow(nowMs: number, floorMs = 1): number {
  const base = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  return Math.max(floorMs, base);
}

/** Edit stamp past the one it replaces, so an action still wins when this device's clock runs behind. */
const stampAfter = (session: FocusSession, nowMs: number): number => safeNow(nowMs, session.updatedAtMs + 1);

export function createFocusSession(params: {
  title: string;
  plannedMinutes: number;
  block?: FocusBlockRef;
  nowMs: number;
  id?: string;
  /** A manual stop this session must outrank, even when this device's clock runs behind. */
  afterMs?: number;
}): FocusSession {
  const startedAtMs = safeNow(params.nowMs);
  const plannedMinutes = Math.max(1, Math.round(params.plannedMinutes));
  const title = params.title.trim() || FREE_FOCUS_TITLE_AR;
  const id = params.id?.trim() || `focus_${startedAtMs}_${params.block?.blockId ?? 'free'}`;
  return {
    id,
    ...(params.block ? { block: { blockId: params.block.blockId, dateKey: params.block.dateKey } } : {}),
    title,
    plannedMinutes,
    elapsedMinutes: 0,
    startedAtMs,
    updatedAtMs: Math.max(startedAtMs, (params.afterMs ?? 0) + 1),
    endsAtMs: startedAtMs + plannedMinutes * 60_000,
    phase: 'running',
  };
}

export function computeElapsedMinutes(
  session: FocusSession | null | undefined,
  remainingSeconds: number,
  totalSeconds: number,
  isFinal = false
): number {
  const spentSec = Math.max(0, totalSeconds - Math.max(0, remainingSeconds));
  if (isFinal && remainingSeconds <= 0 && session) {
    return Math.max(session.plannedMinutes, Math.round(spentSec / 60));
  }
  const computed = isFinal ? Math.round(spentSec / 60) : Math.floor(spentSec / 60);
  return Math.max(session?.elapsedMinutes ?? 0, computed);
}

export function startFocusPomodoro(
  prev: PomodoroState,
  params: { title: string; plannedMinutes: number; block?: FocusBlockRef; nowMs: number; id?: string }
): PomodoroState {
  const plannedMinutes = Math.max(1, Math.round(params.plannedMinutes));
  const totalSeconds = plannedMinutes * 60;
  return {
    ...prev,
    phase: 'focus',
    presetMinutes: plannedMinutes === 50 ? 50 : 25,
    remainingSeconds: totalSeconds,
    totalSeconds,
    isRunning: true,
    focusSession: createFocusSession({ ...params, plannedMinutes, afterMs: prev.stoppedAtMs }),
    endsAtMs: safeNow(params.nowMs) + totalSeconds * 1000,
  };
}

export function pauseFocusPomodoro(prev: PomodoroState, remainingSeconds: number, nowMs: number): PomodoroState {
  const rem = Math.max(0, Math.round(remainingSeconds));
  const session = prev.focusSession;
  if (!session || session.phase === 'finished') {
    // A newer stamp lets a paused break reach other devices.
    const focusSession = session ? { ...session, updatedAtMs: stampAfter(session, nowMs) } : null;
    return { ...prev, remainingSeconds: rem, isRunning: false, endsAtMs: null, focusSession };
  }
  return {
    ...prev,
    remainingSeconds: rem,
    isRunning: false,
    endsAtMs: null,
    focusSession: {
      ...session,
      phase: 'paused',
      endsAtMs: null,
      elapsedMinutes: computeElapsedMinutes(session, rem, prev.totalSeconds, false),
      updatedAtMs: stampAfter(session, nowMs),
    },
  };
}

export function resumeFocusPomodoro(
  prev: PomodoroState,
  remainingSeconds: number,
  nowMs: number,
  fallbackBinding?: { title: string; block?: FocusBlockRef }
): PomodoroState {
  const rem = Math.max(1, Math.round(remainingSeconds || prev.totalSeconds || prev.presetMinutes * 60));
  const existing = prev.focusSession;
  if (prev.phase !== 'focus') {
    const ts = safeNow(nowMs);
    const focusSession = existing ? { ...existing, updatedAtMs: stampAfter(existing, nowMs) } : null;
    return { ...prev, remainingSeconds: rem, isRunning: true, endsAtMs: ts + rem * 1000, focusSession };
  }
  if (!existing || existing.phase === 'finished') {
    const plannedMinutes = Math.max(1, Math.round((prev.totalSeconds || rem) / 60));
    const session = createFocusSession({
      title: fallbackBinding?.title || FREE_FOCUS_TITLE_AR,
      plannedMinutes,
      block: fallbackBinding?.block,
      nowMs, afterMs: prev.stoppedAtMs,
    });
    return {
      ...prev,
      phase: 'focus',
      remainingSeconds: rem,
      totalSeconds: Math.max(rem, prev.totalSeconds || plannedMinutes * 60),
      isRunning: true,
      focusSession: { ...session, endsAtMs: session.startedAtMs + rem * 1000 },
      endsAtMs: session.startedAtMs + rem * 1000,
    };
  }
  const ts = safeNow(nowMs, existing.startedAtMs);
  return {
    ...prev,
    remainingSeconds: rem,
    isRunning: true,
    endsAtMs: ts + rem * 1000,
    focusSession: {
      ...existing,
      phase: 'running',
      endsAtMs: ts + rem * 1000,
      elapsedMinutes: computeElapsedMinutes(existing, rem, prev.totalSeconds, false),
      updatedAtMs: stampAfter(existing, nowMs),
    },
  };
}

export function extendFocusPomodoro(
  prev: PomodoroState,
  remainingSeconds: number,
  deltaMinutes: number,
  nowMs: number
): PomodoroState {
  const delta = Math.max(1, Math.round(deltaMinutes));
  const deltaSec = delta * 60;
  const nextRemaining = Math.max(0, Math.round(remainingSeconds)) + deltaSec;
  const nextTotal = Math.max(nextRemaining, prev.totalSeconds + deltaSec);
  const session = prev.focusSession;
  if (!session || session.phase === 'finished') {
    const endsAtMs = prev.isRunning ? safeNow(nowMs) + nextRemaining * 1000 : null;
    // Stamped, or the longer break never reaches the other devices.
    const focusSession = session ? { ...session, updatedAtMs: stampAfter(session, nowMs) } : session;
    return { ...prev, remainingSeconds: nextRemaining, totalSeconds: nextTotal, endsAtMs, focusSession };
  }
  const ts = safeNow(nowMs, session.startedAtMs);
  const running = prev.isRunning && session.phase === 'running';
  return {
    ...prev,
    remainingSeconds: nextRemaining,
    totalSeconds: nextTotal,
    endsAtMs: running ? ts + nextRemaining * 1000 : null,
    focusSession: {
      ...session,
      plannedMinutes: session.plannedMinutes + delta,
      updatedAtMs: stampAfter(session, nowMs),
      endsAtMs: running ? ts + nextRemaining * 1000 : null,
    },
  };
}

export function completeFocusPomodoro(
  prev: PomodoroState,
  remainingSeconds: number,
  outcome: FocusOutcome | undefined,
  nowMs: number,
  opts?: FocusCycleOptions
): FocusCompletionTransition {
  const base = normalizeDailyCycles(prev, opts?.todayIso);
  const rem = Math.max(0, Math.round(remainingSeconds));
  const session = base.focusSession;
  // Stopped without a break: the next free session starts at the preset, not at the last block's length.
  const stopped = { phase: 'focus', remainingSeconds: 0, isRunning: false, endsAtMs: null, totalSeconds: (base.presetMinutes === 50 ? 50 : 25) * 60 } as const;
  // Already finished (a late "finish" during the break): its result and cycle stand.
  if (session?.phase === 'finished') {
    const next: PomodoroState = base.phase === 'break'
      ? { ...base, ...stopped }
      : base;
    return { next, writeBack: null };
  }
  const ts = safeNow(nowMs, session?.startedAtMs ?? 1);
  const finalOutcome = resolveFocusOutcome(rem, base.totalSeconds, outcome);
  const actualMinutes = computeElapsedMinutes(session, rem, base.totalSeconds, true);
  const finishedSession: FocusSession | null = session
    ? { ...session, phase: 'finished', outcome: finalOutcome, elapsedMinutes: actualMinutes, updatedAtMs: stampAfter(session, nowMs), endsAtMs: ts }
    : null;
  const writeBack = buildFocusWriteBack(finishedSession, actualMinutes, finalOutcome, ts, opts?.todayIso);
  const completedCycles = finalOutcome === 'completed' ? base.completedCycles + 1 : base.completedCycles;
  const breakSec = resolveBreakSeconds(completedCycles, opts);
  const next: PomodoroState = opts?.transitionToBreak
    ? { ...base, phase: 'break', remainingSeconds: breakSec, totalSeconds: breakSec, isRunning: true, endsAtMs: ts + breakSec * 1000, completedCycles, focusSession: finishedSession }
    : { ...base, ...stopped, completedCycles, focusSession: finishedSession };
  return { next, writeBack };
}

export function updateFinishedFocusOutcome(
  prev: PomodoroState,
  outcome: FocusOutcome,
  nowMs: number,
  todayIso?: string
): FocusCompletionTransition {
  const session = prev.focusSession;
  if (!session || session.phase !== 'finished') return { next: prev, writeBack: null };
  const ts = safeNow(nowMs, session.startedAtMs);
  const updated: FocusSession = { ...session, outcome, updatedAtMs: stampAfter(session, nowMs) };
  const cycles = prev.completedCycles + Number(outcome === 'completed') - Number(session.outcome === 'completed');
  const writeBack = buildFocusWriteBack(updated, updated.elapsedMinutes, outcome, updated.endsAtMs ?? ts, todayIso);
  return { next: { ...prev, completedCycles: Math.max(0, cycles), focusSession: updated }, writeBack };
}
