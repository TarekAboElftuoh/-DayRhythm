import type { QuietModeType } from '../types/dayrhythm';

export const QUIET_MODE_KEY = 'dayrhythm_quiet_mode_v1';
export const QUIET_UNTIL_KEY = 'dayrhythm_quiet_until_ts_v1';
export const QUIET_UPDATED_AT_KEY = 'dayrhythm_quiet_mode_updated_at_v1';

export interface QuietSnapshot {
  mode: QuietModeType;
  /** null = no end time (normal, or "until I cancel it"). */
  untilTs: number | null;
  remainingSec: number;
}

type QuietStorage = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStorage = (): QuietStorage | undefined => {
  try { return localStorage; } catch { return undefined; }
};

/** A meeting mode whose end time has passed is 'normal'. */
export function resolveQuiet(mode: QuietModeType, untilTs: number | null | undefined, nowMs = Date.now()): QuietSnapshot {
  const until = mode !== 'normal' && typeof untilTs === 'number' && Number.isFinite(untilTs) && untilTs > 0 ? untilTs : null;
  if (until !== null && until <= nowMs) return { mode: 'normal', untilTs: null, remainingSec: 0 };
  return { mode, untilTs: until, remainingSec: until === null ? 0 : Math.max(1, Math.ceil((until - nowMs) / 1000)) };
}

export function readStoredQuiet(storage = defaultStorage()): { mode: QuietModeType; untilTs: number | null; updatedAt: number } {
  try {
    const saved = storage?.getItem(QUIET_MODE_KEY);
    const mode: QuietModeType =
      saved === 'mute_audio' || saved === 'vibrate_only' || saved === 'silent_all' ? saved : 'normal';
    const until = Number(storage?.getItem(QUIET_UNTIL_KEY) || 0);
    return {
      mode,
      untilTs: Number.isFinite(until) && until > 0 ? until : null,
      updatedAt: Number(storage?.getItem(QUIET_UPDATED_AT_KEY) || 0) || 0,
    };
  } catch {
    return { mode: 'normal', untilTs: null, updatedAt: 0 };
  }
}

/** Omit updatedAt for an expiry: it is not a user change, so it must not outrank a remote extension. */
export function writeStoredQuiet(mode: QuietModeType, untilTs: number | null, updatedAt?: number, storage = defaultStorage()): void {
  try {
    storage?.setItem(QUIET_MODE_KEY, mode);
    storage?.setItem(QUIET_UNTIL_KEY, untilTs === null ? 'null' : String(untilTs));
    if (updatedAt !== undefined) storage?.setItem(QUIET_UPDATED_AT_KEY, String(updatedAt));
  } catch { /* ignore */ }
}

export function loadQuietState(nowMs = Date.now(), storage = defaultStorage()): QuietSnapshot {
  const stored = readStoredQuiet(storage);
  const resolved = resolveQuiet(stored.mode, stored.untilTs, nowMs);
  if (resolved.mode !== stored.mode) writeStoredQuiet(resolved.mode, null, undefined, storage);
  return resolved;
}

export const quietSig = (mode: QuietModeType, untilTs: number | null, adhanOverrideSilent: boolean): string =>
  `${mode}:${mode === 'normal' ? null : untilTs}:${adhanOverrideSilent}`;

/**
 * The state to apply for a remote/backup quiet update, or null when nothing changes.
 * A change is a different mode or a different end time (undefined = sender did not say), and it must be newer.
 */
export function pickIncomingQuiet(
  incoming: { mode: QuietModeType; untilTs?: number | null; updatedAt: number },
  current: { mode: QuietModeType; untilTs: number | null; updatedAt: number },
  nowMs = Date.now()
): QuietSnapshot | null {
  const next = resolveQuiet(incoming.mode, incoming.untilTs, nowMs);
  const now = resolveQuiet(current.mode, current.untilTs, nowMs);
  const changed = next.mode !== now.mode || (incoming.untilTs !== undefined && next.untilTs !== now.untilTs);
  if (!changed) return null;
  return current.updatedAt === 0 || incoming.updatedAt > current.updatedAt ? next : null;
}
