import type { DayTask } from '../../types/rhythm/dayTask';

/** Pure 30-day retention & auto-purge helpers for completed tasks and tombstones. */

export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const DONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Live completed task whose `completedAt` is strictly older than 30 days. Legacy rows without `completedAt` never expire. */
export function isExpiredCompleted(t: DayTask, now: number): boolean {
  return !t.deleted && t.completed && t.completedAt !== undefined && now - t.completedAt > DONE_TTL_MS;
}

/** Drops expired tombstones and expired completed tasks. Returns the exact same array reference when nothing is dropped. */
export function purgeStale(all: DayTask[], now: number): DayTask[] {
  const kept = all.filter((t) => !(t.deleted && now - t.updatedAtMs > TOMBSTONE_TTL_MS) && !isExpiredCompleted(t, now));
  return kept.length === all.length ? all : kept;
}
