/**
 * Habit sync safety (mirrors the medications tombstones): ids deleted here stay deleted, and
 * `habitsUpdatedAt` lets an older full list be ignored. Imports no barrels, so any path can use it.
 */
import { sanitizeIdToken } from '../firebase/sanitizeShared';
import { reissuedHabitId } from '../engines/rhythm/habitAge';

export const HABITS_DELETED_IDS_STORAGE_KEY = 'dayrhythm_deleted_habit_ids_v1';
export const HABITS_UPDATED_AT_STORAGE_KEY = 'dayrhythm_habits_updated_at_v1';
const MAX_DELETED_IDS = 100;

export function cleanDeletedHabitIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw
    .filter((s): s is string => typeof s === 'string' && /[a-zA-Z0-9_-]/.test(s))
    .map((s) => sanitizeIdToken(s, 'hab'));
  return Array.from(new Set(ids)).slice(-MAX_DELETED_IDS);
}

export function loadDeletedHabitIds(): string[] {
  try {
    return cleanDeletedHabitIds(JSON.parse(localStorage.getItem(HABITS_DELETED_IDS_STORAGE_KEY) || '[]'));
  } catch {
    return [];
  }
}

function saveDeletedHabitIds(ids: string[]): string[] {
  const clean = cleanDeletedHabitIds(ids);
  try { localStorage.setItem(HABITS_DELETED_IDS_STORAGE_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
  return clean;
}

export function addDeletedHabitIds(ids: string[]): void {
  if (ids.length > 0) saveDeletedHabitIds([...loadDeletedHabitIds(), ...ids]);
}

export function clearDeletedHabitIds(ids: string[]): void {
  const drop = new Set(ids);
  const current = loadDeletedHabitIds();
  if (current.some((id) => drop.has(id))) saveDeletedHabitIds(current.filter((id) => !drop.has(id)));
}

/**
 * Manual backup import: a habit deleted earlier returns under a new id. Clearing its tombstone
 * would not survive sync, because other devices still hold it and would delete the habit again.
 */
export function reissueDeletedHabitIds<T extends { id: string }>(list: T[]): T[] {
  const deleted = new Set(loadDeletedHabitIds());
  return list.map((h) => (deleted.has(h.id) ? { ...h, id: reissuedHabitId(h.id) } : h));
}

/** Union of local and incoming tombstones, persisted. */
export function mergeDeletedHabitIds(incoming: unknown): string[] {
  const local = loadDeletedHabitIds();
  const remote = cleanDeletedHabitIds(incoming);
  return remote.length > 0 ? saveDeletedHabitIds([...local, ...remote]) : local;
}

export function filterDeletedHabits<T extends { id: string }>(list: T[], deleted: string[] = loadDeletedHabitIds()): T[] {
  const drop = new Set(deleted);
  return drop.size > 0 ? list.filter((h) => !drop.has(h.id)) : list;
}

export function loadHabitsUpdatedAt(): number {
  try {
    const raw = Number(localStorage.getItem(HABITS_UPDATED_AT_STORAGE_KEY) || 0);
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  } catch {
    return 0;
  }
}

/** Keeps the sender's timestamp; unknown (older clients) leaves the local one alone. */
export function storeHabitsUpdatedAt(ms: unknown): void {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return;
  try { localStorage.setItem(HABITS_UPDATED_AT_STORAGE_KEY, String(Math.round(ms))); } catch { /* ignore */ }
}

/** A local habit change. */
export function bumpHabitsUpdatedAt(): void {
  storeHabitsUpdatedAt(Math.max(Date.now(), loadHabitsUpdatedAt() + 1));
}

export function isStaleHabitList(incomingUpdatedAt: unknown): boolean {
  return typeof incomingUpdatedAt === 'number' && incomingUpdatedAt > 0 && incomingUpdatedAt < loadHabitsUpdatedAt();
}

/** Outgoing sync fields. Pass `withList` only when the same payload carries the habits list. */
export function habitSyncFields(withList: boolean): { deletedHabitIds: string[]; habitsUpdatedAt?: number } {
  const habitsUpdatedAt = withList ? loadHabitsUpdatedAt() : 0;
  return { deletedHabitIds: loadDeletedHabitIds(), ...(habitsUpdatedAt > 0 ? { habitsUpdatedAt } : {}) };
}
