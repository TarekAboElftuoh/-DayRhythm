export { buildOccurrenceKey } from '../engines/rhythm/occurrenceKey';

export const FIRED_KEYS_STORAGE_KEY = 'firedKeys';
export const DISMISSED_KEYS_STORAGE_KEY = 'dismissedKeys';
export const DISMISSED_KEYS_EVENT = 'dr:dismissed-keys';
export const CLOCK_DRIFT_TOLERANCE_MS = 120_000;
const CLOCK_DRIFT_TOLERANCE_MIN = 2;
/** Dated keys are kept for this many days (covers timezone skew + late cloud merges). */
const KEEP_DAYS = 2;
const MAX_UNDATED_KEYS = 200;

/**
 * Fires on a live minute transition (`prevMin < triggerMin` -> `nowMin >= triggerMin`),
 * OR on initial mount / same-minute recalculation ONLY when `nowMin === triggerMin` (happening live right now).
 * Past occurrences (`nowMin > triggerMin` on mount/same-minute) are suppressed.
 */
export function isLiveTransition(
  prevMin: number | null,
  nowMin: number,
  triggerMin: number,
  maxLagMin = 4
): boolean {
  if (prevMin === null || nowMin === prevMin) {
    return nowMin === triggerMin;
  }
  const effectivePrev = nowMin < prevMin ? -1 : prevMin;
  // Egypt DST spring-forward jumps 23:59 -> 01:00 (or 00:00 -> 01:00); catch skipped 00:00-00:59 triggers.
  const isSpringForwardJump =
    (prevMin >= 1435 && nowMin >= 60 && nowMin <= 60 + maxLagMin) ||
    (nowMin - prevMin >= 60 && nowMin - prevMin <= 60 + maxLagMin);
  const allowedLag = isSpringForwardJump ? 60 + maxLagMin : maxLagMin;
  return (
    effectivePrev < triggerMin &&
    nowMin >= triggerMin &&
    nowMin - triggerMin <= allowedLag
  );
}

function readKeyList(storage: Storage | undefined, storageKey: string): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string' && v.length > 0);
  } catch {
    return [];
  }
}

/** Extracts the epoch-day of the date embedded in `${id}_${yyyy-mm-dd|yyyymmdd}_${minute}`; null if absent. */
export function occurrenceKeyDay(key: string): number | null {
  const m = /_(\d{4})-?(\d{2})-?(\d{2})_-?\d+$/.exec(key);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? Math.floor(ms / 86_400_000) : null;
}

/** Drops keys whose embedded date is older than KEEP_DAYS (relative to `nowMs`). Undated keys are kept. */
export function pruneKeysByDate(keys: string[], nowMs: number = Date.now()): string[] {
  const today = Math.floor(nowMs / 86_400_000);
  return keys.filter((k) => {
    const day = occurrenceKeyDay(k);
    return day === null || day >= today - KEEP_DAYS;
  });
}

function writeKeyList(
  storage: Storage | undefined,
  storageKey: string,
  keys: string[],
  keepKey?: string
): string[] {
  // Append-order dedupe (existing first, new at the end), then date-based prune — never a count cap on dated keys.
  let deduped = Array.from(new Set(keys.filter((k) => k.length > 0)));
  // `keepKey` (the alert that just fired) survives even when its date is old.
  const kept = new Set(pruneKeysByDate(deduped));
  deduped = deduped.filter((k) => k === keepKey || kept.has(k));
  const undated = deduped.filter((k) => occurrenceKeyDay(k) === null);
  if (undated.length > MAX_UNDATED_KEYS) {
    const drop = new Set(undated.slice(0, undated.length - MAX_UNDATED_KEYS));
    deduped = deduped.filter((k) => !drop.has(k));
  }
  if (!storage) return deduped;
  try {
    storage.setItem(storageKey, JSON.stringify(deduped));
  } catch {
    // ignore storage quota errors
  }
  return deduped;
}

export function hasFiredInSession(occurrenceKey: string): boolean {
  if (!occurrenceKey || typeof window === 'undefined') return false;
  return matchesKeyWithDrift(readKeyList(window.sessionStorage, FIRED_KEYS_STORAGE_KEY), occurrenceKey);
}

export function markFiredInSession(occurrenceKey: string): void {
  if (!occurrenceKey || typeof window === 'undefined') return;
  const existing = readKeyList(window.sessionStorage, FIRED_KEYS_STORAGE_KEY);
  if (existing.includes(occurrenceKey)) return;
  writeKeyList(window.sessionStorage, FIRED_KEYS_STORAGE_KEY, [...existing, occurrenceKey], occurrenceKey);
}

export function readDismissedKeys(): string[] {
  if (typeof window === 'undefined') return [];
  return readKeyList(window.localStorage, DISMISSED_KEYS_STORAGE_KEY);
}

export function addDismissedKeys(keys: string[]): string[] {
  if (typeof window === 'undefined') return [];
  const valid = keys.filter((k) => typeof k === 'string' && k.length > 0);
  if (valid.length === 0) return readDismissedKeys();
  const existing = readKeyList(window.localStorage, DISMISSED_KEYS_STORAGE_KEY);
  const next = writeKeyList(window.localStorage, DISMISSED_KEYS_STORAGE_KEY, [...existing, ...valid]);
  if (typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event(DISMISSED_KEYS_EVENT));
  return next;
}

function parseOccurrenceKey(key: string): { prefix: string; minute: number } | null {
  const lastUnderscore = key.lastIndexOf('_');
  if (lastUnderscore <= 0) return null;
  const minStr = key.slice(lastUnderscore + 1);
  const minute = Number(minStr);
  if (!Number.isFinite(minute)) return null;
  return { prefix: key.slice(0, lastUnderscore + 1), minute };
}

export const REMOTE_TRIGGER_MAX_AGE_MS = 300_000;

/** Replay guard for remote ring signals: needs a key, not already dismissed, and not stale. */
export function shouldAcceptRemoteTrigger(
  occurrenceKey: string | undefined,
  timestampMs: number | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!occurrenceKey) return false;
  if (timestampMs && Math.abs(nowMs - timestampMs) > REMOTE_TRIGGER_MAX_AGE_MS) return false;
  return !isOccurrenceDismissed(occurrenceKey);
}

function matchesKeyWithDrift(keys: string[], occurrenceKey: string): boolean {
  if (keys.includes(occurrenceKey)) return true;

  // Legacy Android water key `water_<date>_<cup>`: the tail is a cup number, not a minute.
  if (/^water_\d{4}-\d{2}-\d{2}_\d+$/.test(occurrenceKey)) return false;
  const target = parseOccurrenceKey(occurrenceKey);
  if (!target) return false;
  return keys.some((entry) => {
    if (!entry.startsWith(target.prefix)) return false;
    const otherMin = Number(entry.slice(target.prefix.length));
    return Number.isFinite(otherMin) && Math.abs(otherMin - target.minute) <= CLOCK_DRIFT_TOLERANCE_MIN;
  });
}

/**
 * Checks whether an occurrence key (or a ±120s / ±2m clock-drifted counterpart) was already dismissed.
 */
export function isOccurrenceDismissed(occurrenceKey?: string): boolean {
  if (!occurrenceKey) return false;
  return matchesKeyWithDrift(readDismissedKeys(), occurrenceKey);
}
