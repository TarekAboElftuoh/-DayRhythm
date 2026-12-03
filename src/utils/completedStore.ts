/**
 * Completed items: the account holds `completedOverrides`, this is the offline copy. Block ids carry
 * no date, so each entry is stamped here and dropped 14 days later.
 */
import { daysBetween } from '../engines/hydration/hydrationDays';

export const COMPLETED_STORAGE_KEY = 'dayrhythm_completed_overrides_v1';
export const COMPLETED_KEEP_DAYS = 14;

export type CompletedMap = Record<string, boolean>;
export type CompletedDates = Record<string, string>;

export const todayStamp = (): string => new Date().toISOString().slice(0, 10);

const isExpired = (dateIso: string, todayIso: string): boolean => daysBetween(dateIso, todayIso) > COMPLETED_KEEP_DAYS;

function readStored(): { map: CompletedMap; dates: CompletedDates } {
  try {
    const raw = JSON.parse(localStorage.getItem(COMPLETED_STORAGE_KEY) || '{}');
    return { map: raw?.map ?? {}, dates: raw?.dates ?? {} };
  } catch {
    return { map: {}, dates: {} };
  }
}

export const storedCompleted = (): CompletedMap => readStored().map;

/**
 * Stamps, prunes and stores the map. A date from the account wins; otherwise an unchanged entry
 * keeps its stamp and a new or flipped one is stamped today.
 */
export function saveCompleted(
  map: CompletedMap,
  remoteDates: CompletedDates = {},
  todayIso = todayStamp()
): { map: CompletedMap; dates: CompletedDates } {
  const stored = readStored();
  const out = { map: {} as CompletedMap, dates: {} as CompletedDates };
  for (const [id, done] of Object.entries(map)) {
    const date = remoteDates[id] ?? (stored.map[id] === done ? stored.dates[id] : undefined) ?? todayIso;
    if (isExpired(date, todayIso)) continue;
    out.map[id] = done;
    out.dates[id] = date;
  }
  try { localStorage.setItem(COMPLETED_STORAGE_KEY, JSON.stringify(out)); } catch { /* ignore */ }
  return out;
}

export function loadCompleted(todayIso = todayStamp()): CompletedMap {
  return saveCompleted(readStored().map, {}, todayIso).map;
}

/** Cloud keys to delete (older than 14 days) and undated ones to stamp. */
export function completedCloudCleanup(
  map: CompletedMap = {},
  dates: CompletedDates = {},
  todayIso = todayStamp()
): { expired: string[]; stamps: CompletedDates } {
  const expired: string[] = [];
  const stamps: CompletedDates = {};
  for (const id of Object.keys(map)) {
    if (!dates[id]) stamps[id] = todayIso;
    else if (isExpired(dates[id], todayIso)) expired.push(id);
  }
  return { expired, stamps };
}
