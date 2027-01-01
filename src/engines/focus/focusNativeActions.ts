import type {
  FocusBlockRef,
  FocusBlockResult,
  FocusSession,
  LifeProfile,
  PomodoroState,
} from '../../types/dayrhythm';
import type { NativeFocusAction, NativeFocusActionKind } from '../../services/nativeBridgeTypes';
import { focusResultKey } from './focusBlocks';
import {
  completeFocusPomodoro,
  computeElapsedMinutes,
  extendFocusPomodoro,
  FREE_FOCUS_TITLE_AR,
  pauseFocusPomodoro,
  resumeFocusPomodoro,
  startFocusPomodoro,
  type FocusCompletionTransition,
} from './focusSession';

export const NATIVE_FOCUS_ACTION_EVENT = 'dayrhythm:focus-action';

const VALID_FOCUS_ACTIONS: readonly NativeFocusActionKind[] = [
  'focus_pause',
  'focus_resume',
  'focus_extend_5',
  'focus_complete',
  'focus_toggle',
];

export function isNativeFocusActionKind(raw: unknown): raw is NativeFocusActionKind {
  return typeof raw === 'string' && (VALID_FOCUS_ACTIONS as readonly string[]).includes(raw);
}

/** Parses direct `NativeFocusAction`, Windows `{ type: 'focus-action', ... }`, or Android `{ kind: 'focus_*' }`. */
export function parseNativeFocusAction(raw: unknown): NativeFocusAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const actionRaw = obj.action ?? obj.kind;
  if (!isNativeFocusActionKind(actionRaw)) return null;
  const sessionId = typeof obj.sessionId === 'string' ? obj.sessionId.trim() : '';
  const actionId =
    typeof obj.actionId === 'string' && obj.actionId.trim()
      ? obj.actionId.trim()
      : `${sessionId || 'active'}:${actionRaw}`;
  const timestampMs = typeof obj.timestampMs === 'number' && Number.isFinite(obj.timestampMs) && obj.timestampMs > 0
    ? Math.floor(obj.timestampMs)
    : undefined;
  return { action: actionRaw, actionId, sessionId, ...(timestampMs !== undefined ? { timestampMs } : {}) };
}

export function applyNativeFocusAction(
  prev: PomodoroState,
  action: NativeFocusAction,
  remainingSeconds: number,
  nowMs: number,
  opts?: { todayIso?: string; longBreakEnabled?: boolean; longBreakMinutes?: number; longBreakEvery?: number }
): { matched: boolean; next: PomodoroState; writeBack: FocusCompletionTransition['writeBack'] } {
  const session = prev.focusSession;
  if (action.action === 'focus_toggle') {
    if (!session || session.phase === 'finished') {
      const plannedMinutes = prev.presetMinutes === 50 ? 50 : 25;
      return {
        matched: true,
        next: startFocusPomodoro(prev, { title: FREE_FOCUS_TITLE_AR, plannedMinutes, nowMs }),
        writeBack: null,
      };
    }
    if (action.sessionId && session.id !== action.sessionId) return { matched: false, next: prev, writeBack: null };
    // Early Android tile tap queued before an already-running session loaded: ignore to prevent clobber/double-start.
    if (!action.sessionId && action.timestampMs && action.timestampMs < session.startedAtMs) {
      return { matched: false, next: prev, writeBack: null };
    }
    return {
      matched: true,
      next: prev.isRunning
        ? pauseFocusPomodoro(prev, remainingSeconds, nowMs)
        : resumeFocusPomodoro(prev, remainingSeconds, nowMs),
      writeBack: null,
    };
  }
  if (!session || session.phase === 'finished') return { matched: false, next: prev, writeBack: null };
  if (action.sessionId && session.id !== action.sessionId) return { matched: false, next: prev, writeBack: null };

  if (action.action === 'focus_pause') {
    return { matched: true, next: pauseFocusPomodoro(prev, remainingSeconds, nowMs), writeBack: null };
  }
  if (action.action === 'focus_resume') {
    return { matched: true, next: resumeFocusPomodoro(prev, remainingSeconds, nowMs), writeBack: null };
  }
  if (action.action === 'focus_extend_5') {
    return { matched: true, next: extendFocusPomodoro(prev, remainingSeconds, 5, nowMs), writeBack: null };
  }
  // Decision #11: unified >= 80% rule with actual elapsed minutes (matches in-app "إنهاء").
  const done = completeFocusPomodoro(prev, remainingSeconds, undefined, nowMs, opts);
  return { matched: true, next: done.next, writeBack: done.writeBack };
}

export function applyFocusBlockWriteBack(
  profile: LifeProfile,
  block: FocusBlockRef,
  result: FocusBlockResult
): LifeProfile {
  const key = focusResultKey(block.dateKey, block.blockId);
  const old = profile.focusBlockResults?.[key];
  // A second session on the same block adds to the first; a new outcome for the same session does not.
  const earlier = old ? (old.sessionId === result.sessionId ? old.earlierMinutes ?? 0 : old.actualMinutes) : 0;
  return {
    ...profile,
    focusBlockResults: {
      ...(profile.focusBlockResults ?? {}),
      [key]: earlier > 0 ? { ...result, actualMinutes: earlier + result.actualMinutes, earlierMinutes: earlier } : result,
    },
  };
}

export function toggleAutoStartFocusBlock(profile: LifeProfile, blockId: string): LifeProfile {
  const cleanId = blockId.trim();
  if (!cleanId) return profile;
  const current = profile.autoStartFocusBlockIds ?? [];
  const next = current.includes(cleanId)
    ? current.filter((id) => id !== cleanId)
    : [...current, cleanId];
  return { ...profile, autoStartFocusBlockIds: next };
}

export function buildFocusQuickActions(session: FocusSession | null | undefined): NativeFocusAction[] {
  if (!session || session.phase === 'finished') return [];
  const primary: NativeFocusActionKind = session.phase === 'running' ? 'focus_pause' : 'focus_resume';
  const kinds: readonly NativeFocusActionKind[] = [primary, 'focus_extend_5', 'focus_complete'];
  return kinds.map((action) => ({
    action,
    actionId: `${session.id}:${action}`,
    sessionId: session.id,
  }));
}

export function liveFocusSessionSnapshot(
  pomodoro: PomodoroState,
  remainingSeconds: number
): FocusSession | null {
  const session = pomodoro.focusSession;
  if (!session || session.phase === 'finished') return null;
  const elapsedMinutes = computeElapsedMinutes(session, remainingSeconds, pomodoro.totalSeconds, false);
  return {
    ...session,
    elapsedMinutes,
    phase: pomodoro.isRunning ? 'running' : 'paused',
    endsAtMs: pomodoro.isRunning ? session.endsAtMs : null,
  };
}
