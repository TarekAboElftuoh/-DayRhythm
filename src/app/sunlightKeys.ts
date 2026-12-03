import type { SunlightSessionId, SunlightSettings } from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { buildOccurrenceKey } from './alarmOccurrenceGuard';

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

type SessionLocks = Partial<Record<SunlightSessionId, SessionLock>>;
/** `pending` = the latest times of not-yet-started sessions, i.e. what native Android was last told. */
type LockStore = { date: string; locks: SessionLocks; pending?: SessionLocks };

function readLocks(dateIso: string): LockStore {
  try {
    const parsed = JSON.parse(localStorage.getItem(SUNLIGHT_LOCK_STORAGE_KEY) || 'null') as LockStore | null;
    if (parsed?.date === dateIso && parsed.locks) return parsed;
  } catch { /* ignore */ }
  return { date: dateIso, locks: {} };
}

/**
 * Freezes a session's times once it starts (persisted, so a reload keeps them): later weather updates
 * cannot move the end bell. If the app was asleep at the start, the last pre-start times win, since native
 * alarms fired on those. A user snooze still shifts the locked times; changed settings or prayer anchors
 * drop the lock.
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
    /** False until weather has loaded: freshly computed placeholder times must not be locked. */
    canLock: boolean;
  }
): KeyedSunSession[] {
  const store = readLocks(opts.dateIso);
  const pending: SessionLocks = (store.pending ??= {});
  let changed = false;
  const out = sessions.map((s): KeyedSunSession => {
    const offset = opts.offsets[s.id] ?? 0;
    const sig = JSON.stringify([opts.settings.sessions?.[s.id], opts.settings.skinTone, opts.settings.exposureMode, opts.anchors]);
    let lock = store.locks[s.id];
    const last = pending[s.id];
    if (lock?.sig !== sig && s.enabled && last?.sig === sig && opts.nowMin >= last.startMinutes) {
      lock = store.locks[s.id] = last;
      changed = true;
    }
    if (lock && lock.sig === sig) {
      const startMinutes = lock.startMinutes + offset - lock.offset;
      return {
        ...s,
        startMinutes,
        endMinutes: lock.endMinutes + offset - lock.offset,
        durationMinutes: lock.durationMinutes,
        alertMinutes: Math.max(0, startMinutes - s.leadMinutes),
        canSnooze: Math.max(opts.nowMin, startMinutes) + 5 + lock.durationMinutes <= s.windowEndMinutes,
        snoozeOffsetMin: offset,
      };
    }
    const { startMinutes, endMinutes, durationMinutes } = s;
    const fresh: SessionLock = { sig, offset, startMinutes, endMinutes, durationMinutes };
    if (s.enabled && opts.nowMin < startMinutes) {
      if (JSON.stringify(last) !== JSON.stringify(fresh)) {
        pending[s.id] = fresh;
        changed = true;
      }
    } else if (s.enabled && opts.canLock) {
      store.locks[s.id] = fresh;
      changed = true;
    }
    return { ...s, snoozeOffsetMin: offset };
  });
  if (changed) {
    try { localStorage.setItem(SUNLIGHT_LOCK_STORAGE_KEY, JSON.stringify(store)); } catch { /* ignore */ }
  }
  return out;
}
