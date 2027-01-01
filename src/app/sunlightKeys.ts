import type { SunlightSessionId, SunlightSettings } from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { buildOccurrenceKey } from './alarmOccurrenceGuard';
import { SUN_SESSION_FAMILY, type SoundFamily } from '../engines/audio/soundRegistry';

export type KeyedSunSession = ComputedSunlightSession & { snoozeOffsetMin?: number };

/**
 * One key per sunlight window per day, so weather drift never creates a second occurrence.
 * The "minute" slot is the user's own snooze offset (0 by default): only an explicit snooze rings again.
 */
export function sunlightOccurrenceKey(
  kind: 'start' | 'end',
  session: { id: SunlightSessionId; snoozeOffsetMin?: number },
  dateIso: string
): string {
  return buildOccurrenceKey(`sunlight_${kind}_${session.id}`, dateIso, session.snoozeOffsetMin ?? 0);
}

export function sunlightAlertMetadata(
  phase: 'start' | 'end',
  session: Parameters<typeof sunlightOccurrenceKey>[1],
  dateIso: string
): { occurrenceKey: string; soundFamily: SoundFamily } {
  return {
    occurrenceKey: sunlightOccurrenceKey(phase, session, dateIso),
    soundFamily: phase === 'end' ? 'sunlight_end' : SUN_SESSION_FAMILY[session.id],
  };
}

/** The start reminder's words; it rings `leadMinutes` before the session. */
export const sunStartLineAr = (labelAr: string, leadMinutes: number | undefined): string =>
  leadMinutes ? `${labelAr} تبدأ بعد ${leadMinutes} د` : `ابدأ ${labelAr} الآن`;

/** The Red Sun session owns the evening: no standalone red-sun / sunset alerts then. */
export function hasActiveRedSunWindow(
  sunEnabled: boolean | undefined,
  sessions: ReadonlyArray<{ id: string; enabled?: boolean }> | undefined
): boolean {
  return Boolean(sunEnabled && sessions?.some((s) => s.id === 'evening' && s.enabled));
}

export const SUNLIGHT_LOCK_STORAGE_KEY = 'dayrhythm_sunlight_lock_v1';

interface SessionLock {
  sig: string;
  offset: number;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
}

type LockStore = { date: string; locks: Partial<Record<SunlightSessionId, SessionLock>> };

function readLocks(dateIso: string): LockStore {
  try {
    const parsed = JSON.parse(localStorage.getItem(SUNLIGHT_LOCK_STORAGE_KEY) || 'null') as LockStore | null;
    if (parsed?.date === dateIso && parsed.locks) return parsed;
  } catch { /* ignore */ }
  return { date: dateIso, locks: {} };
}

/**
 * Freezes a session's times once it starts (persisted, so a reload keeps them): later weather updates
 * cannot move the end bell. A user snooze still shifts the locked times; changed settings or prayer
 * anchors drop the lock.
 */
export function lockStartedSunlightSessions(
  sessions: ComputedSunlightSession[],
  opts: {
    dateIso: string;
    nowMin: number;
    offsets: Partial<Record<SunlightSessionId, number>>;
    settings: SunlightSettings;
    /** Location/date dependent minutes (sunrise, dhuhr, maghrib). */
    anchors: number[];
    /** False until weather has loaded: placeholder times must not be locked. */
    canLock: boolean;
  }
): KeyedSunSession[] {
  const store = readLocks(opts.dateIso);
  let changed = false;
  const out = sessions.map((s): KeyedSunSession => {
    const offset = opts.offsets[s.id] ?? 0;
    const sig = JSON.stringify([opts.settings.sessions?.[s.id], opts.settings.skinTone, opts.settings.exposureMode, opts.anchors]);
    const lock = store.locks[s.id];
    if (lock && lock.sig === sig) {
      const startMinutes = lock.startMinutes + offset - lock.offset;
      return {
        ...s,
        startMinutes,
        endMinutes: lock.endMinutes + offset - lock.offset,
        durationMinutes: lock.durationMinutes,
        alertMinutes: Math.max(0, startMinutes - (offset > 0 ? 0 : s.leadMinutes)),
        canSnooze: Math.max(opts.nowMin, startMinutes) + 5 + lock.durationMinutes <= s.windowEndMinutes,
        snoozeOffsetMin: offset,
      };
    }
    if (opts.canLock && s.enabled && opts.nowMin >= s.startMinutes) {
      const { startMinutes, endMinutes, durationMinutes } = s;
      store.locks[s.id] = { sig, offset, startMinutes, endMinutes, durationMinutes };
      changed = true;
    }
    return { ...s, snoozeOffsetMin: offset };
  });
  if (changed) {
    try { localStorage.setItem(SUNLIGHT_LOCK_STORAGE_KEY, JSON.stringify(store)); } catch { /* ignore */ }
  }
  return out;
}
