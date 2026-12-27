import type { NativeFocusAction, NativeFocusActionKind } from '../services/nativeBridgeTypes';
import type { FocusSession } from '../types/rhythm/waveOne';
import { postCapsuleMessage } from './useCapsuleHost';

export interface CapsuleFocusView {
  sessionId: string;
  title: string;
  paused: boolean;
  elapsedMinutes: number;
  plannedMinutes: number;
  progressPct: number;
}

/** Null unless a running or paused 1A0 session with usable numbers is present. */
export function resolveCapsuleFocus(
  session: FocusSession | null | undefined,
  nowMs: number,
): CapsuleFocusView | null {
  if (!session || (session.phase !== 'running' && session.phase !== 'paused')) return null;
  const { id, plannedMinutes, elapsedMinutes, updatedAtMs, endsAtMs } = session;
  if (typeof id !== 'string' || !id) return null;
  if (!Number.isFinite(plannedMinutes) || plannedMinutes <= 0) return null;
  if (!Number.isFinite(elapsedMinutes) || elapsedMinutes < 0) return null;

  const paused = session.phase === 'paused';
  // While running, time advances from the last update but never past the target end.
  const untilMs = typeof endsAtMs === 'number' && endsAtMs > 0 ? Math.min(nowMs, endsAtMs) : nowMs;
  const sinceMs = !paused && Number.isFinite(updatedAtMs) && updatedAtMs > 0
    ? Math.max(0, untilMs - updatedAtMs)
    : 0;
  const elapsed = Math.floor(elapsedMinutes + sinceMs / 60_000);
  const planned = Math.round(plannedMinutes);

  return {
    sessionId: id,
    title: (typeof session.title === 'string' && session.title.trim()) || 'جلسة تركيز',
    paused,
    elapsedMinutes: elapsed,
    plannedMinutes: planned,
    progressPct: Math.min(100, Math.round((elapsed / Math.max(1, planned)) * 100)),
  };
}

function createActionId(): string {
  return globalThis.crypto?.randomUUID?.()
    ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emitFocusAction(action: NativeFocusActionKind, sessionId: string): void {
  const request: NativeFocusAction = { action, actionId: createActionId(), sessionId };
  postCapsuleMessage({ type: 'capsule-focus-action', ...request });
}
