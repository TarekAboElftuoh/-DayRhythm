import type { PomodoroState } from '../../types/dayrhythm';
import type { WindowsPresenceEvent, WindowsPresenceState } from '../../types/rhythm/waveTwo';
import { pauseFocusPomodoro } from './focusSession';

export const WINDOWS_PRESENCE_EVENT = 'dayrhythm-windows-presence';

const VALID_STATES = new Set<WindowsPresenceState>(['active', 'idle', 'locked', 'presenting']);

export type FocusIdlePauseReason = 'idle' | 'locked';

export interface FocusIdleGap {
  sessionId: string;
  title: string;
  reason: FocusIdlePauseReason;
  gapStartMs: number;
  pausedAtMs: number;
  excludedDriftSeconds: number;
}

export interface FocusIdleReturnPromptState {
  sessionId: string;
  title: string;
  reason: FocusIdlePauseReason;
  gapStartMs: number;
  returnedAtMs: number;
  awaySeconds: number;
  awayMinutes: number;
}

export type PresenceFocusTransition =
  | { kind: 'noop' }
  | { kind: 'pause'; next: PomodoroState; gap: FocusIdleGap }
  | { kind: 'update_gap'; gap: FocusIdleGap }
  | { kind: 'return'; prompt: FocusIdleReturnPromptState };

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Validates an inbound Windows WebView2 presence-state payload (2A0 contract). */
export function parseWindowsPresenceEvent(raw: unknown): WindowsPresenceEvent | null {
  let payload: unknown = raw;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch { return null; }
  }
  if (!payload || typeof payload !== 'object') return null;
  if (Reflect.get(payload, 'type') !== 'presence-state') return null;

  const state = Reflect.get(payload, 'state');
  const idleSinceMs = Reflect.get(payload, 'idleSinceMs');
  const locked = Reflect.get(payload, 'locked');
  const presenting = Reflect.get(payload, 'presenting');
  const timestampMs = Reflect.get(payload, 'timestampMs');

  if (typeof state !== 'string' || !VALID_STATES.has(state as WindowsPresenceState)) return null;
  if (idleSinceMs !== null && !isFiniteNumber(idleSinceMs)) return null;
  if (typeof locked !== 'boolean' || typeof presenting !== 'boolean' || !isFiniteNumber(timestampMs)) return null;

  return {
    type: 'presence-state',
    state: state as WindowsPresenceState,
    idleSinceMs,
    locked,
    presenting,
    timestampMs,
  };
}

export function isAwayPresence(event: WindowsPresenceEvent): boolean {
  return event.locked || event.state === 'idle' || event.state === 'locked';
}

export function isReturnedPresence(event: WindowsPresenceEvent): boolean {
  return !event.locked && (event.state === 'active' || event.state === 'presenting');
}

/**
 * Pure transition for Windows presence events on PC-started focus sessions:
 * - On `idle`/`locked`, auto-pauses active PC-started focus and rolls back pre-detection idle drift
 *   using `idleSinceMs` so elapsed/actual minutes exclude the idle gap.
 * - On user return (`active`), emits a calm return prompt with total away time.
 */
export function applyPresenceToPcFocus(params: {
  pomodoro: PomodoroState;
  currentRemainingSeconds: number;
  event: WindowsPresenceEvent;
  pcStartedSessionIds: ReadonlySet<string>;
  activeGap: FocusIdleGap | null;
  nowMs?: number;
}): PresenceFocusTransition {
  const { pomodoro, currentRemainingSeconds, event, pcStartedSessionIds, activeGap } = params;
  const session = pomodoro.focusSession;
  const nowMs = isFiniteNumber(params.nowMs) ? Math.floor(params.nowMs) : Math.floor(event.timestampMs);

  if (isAwayPresence(event)) {
    const reason: FocusIdlePauseReason = event.locked || event.state === 'locked' ? 'locked' : 'idle';
    if (activeGap && session && activeGap.sessionId === session.id && session.phase === 'paused' && !pomodoro.isRunning) {
      return activeGap.reason !== reason
        ? { kind: 'update_gap', gap: { ...activeGap, reason } }
        : { kind: 'noop' };
    }
    if (!pomodoro.isRunning || pomodoro.phase !== 'focus' || !session || session.phase !== 'running') {
      return { kind: 'noop' };
    }
    if (!pcStartedSessionIds.has(session.id)) {
      return { kind: 'noop' };
    }

    const activeFloorMs = Math.max(session.startedAtMs, session.updatedAtMs);
    const effectiveNowMs = Math.max(activeFloorMs, nowMs);
    const rawGapStart = event.idleSinceMs !== null && event.idleSinceMs > 0 ? Math.floor(event.idleSinceMs) : effectiveNowMs;
    const gapStartMs = Math.max(activeFloorMs, Math.min(effectiveNowMs, rawGapStart));
    const excludedDriftSeconds = Math.max(0, Math.round((effectiveNowMs - gapStartMs) / 1000));
    const restoredRemaining = Math.min(
      pomodoro.totalSeconds,
      Math.max(0, Math.round(currentRemainingSeconds)) + excludedDriftSeconds,
    );
    const next = pauseFocusPomodoro(pomodoro, restoredRemaining, effectiveNowMs);
    return {
      kind: 'pause',
      next,
      gap: {
        sessionId: session.id,
        title: session.title,
        reason,
        gapStartMs,
        pausedAtMs: effectiveNowMs,
        excludedDriftSeconds,
      },
    };
  }

  if (isReturnedPresence(event)) {
    if (!activeGap || !session || activeGap.sessionId !== session.id || session.phase !== 'paused' || pomodoro.isRunning) {
      return { kind: 'noop' };
    }
    const returnedAtMs = Math.max(activeGap.gapStartMs, nowMs);
    const awaySeconds = Math.max(0, Math.round((returnedAtMs - activeGap.gapStartMs) / 1000));
    const awayMinutes = awaySeconds < 60 ? 0 : Math.round(awaySeconds / 60);
    return {
      kind: 'return',
      prompt: {
        sessionId: activeGap.sessionId,
        title: session.title || activeGap.title,
        reason: activeGap.reason,
        gapStartMs: activeGap.gapStartMs,
        returnedAtMs,
        awaySeconds,
        awayMinutes,
      },
    };
  }

  return { kind: 'noop' };
}

export function formatIdleAwayDurationAr(awayMinutes: number): string {
  if (awayMinutes < 1) return 'أقل من دقيقة';
  if (awayMinutes === 1) return 'دقيقة واحدة';
  if (awayMinutes === 2) return 'دقيقتين';
  return `${awayMinutes} د`;
}
