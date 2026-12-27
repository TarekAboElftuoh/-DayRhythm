/**
 * Completed items: the account holds `completedOverrides`, this is the offline copy. Keys are
 * `YYYY-MM-DD:blockId`, so a tick counts for that day only and is dropped 14 days later.
 * Undated legacy keys are ignored.
 */
import { daysBetween } from '../engines/hydration/hydrationDays';
import { getActiveTimeZone } from '../engines/prayer/activeTimeZone';
import { getDateIsoInTimeZone } from '../engines/prayer/formatting';

export const COMPLETED_STORAGE_KEY = 'dayrhythm_completed_overrides_v1';
export const COMPLETED_KEEP_DAYS = 14;

export type CompletedMap = Record<string, boolean>;
export type CompletedDates = Record<string, string>;

export const todayStamp = (): string => getDateIsoInTimeZone(getActiveTimeZone());

export const completedKey = (dateIso: string, id: string): string => `${dateIso}:${id}`;
export const keyDate = (key: string): string | undefined => /^(\d{4}-\d{2}-\d{2}):/.exec(key)?.[1];
export const isDoneOn = (map: CompletedMap, dateIso: string, id: string): boolean | undefined =>
  map[completedKey(dateIso, id)];

const isExpired = (dateIso: string, todayIso: string): boolean => daysBetween(dateIso, todayIso) > COMPLETED_KEEP_DAYS;

function readStored(): CompletedMap {
  try {
    return JSON.parse(localStorage.getItem(COMPLETED_STORAGE_KEY) || '{}')?.map ?? {};
  } catch {
    return {};
  }
}

export const storedCompleted = (): CompletedMap => readStored();

/** Drops undated and expired entries, then stores the map. */
export function saveCompleted(map: CompletedMap, todayIso = todayStamp()): { map: CompletedMap; dates: CompletedDates } {
  const out = { map: {} as CompletedMap, dates: {} as CompletedDates };
  for (const [key, done] of Object.entries(map)) {
    const date = keyDate(key);
    if (!date || isExpired(date, todayIso)) continue;
    out.map[key] = done;
    out.dates[key] = date;
  }
  try { localStorage.setItem(COMPLETED_STORAGE_KEY, JSON.stringify(out)); } catch { /* ignore */ }
  return out;
}

export function loadCompleted(todayIso = todayStamp()): CompletedMap {
  return saveCompleted(readStored(), todayIso).map;
}

/** Cloud keys to delete: undated legacy ones and those older than 14 days. */
export function completedCloudCleanup(map: CompletedMap = {}, todayIso = todayStamp()): string[] {
  return Object.keys(map).filter((key) => {
    const date = keyDate(key);
    return !date || isExpired(date, todayIso);
  });
}
