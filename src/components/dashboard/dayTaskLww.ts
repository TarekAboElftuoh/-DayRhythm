import type { DayTask } from '../../types/rhythm/dayTask';
import { insertTask, migrateDayTask } from './dayTaskModel';
import { cleanCustomLists } from './dayTaskListSeed';
import { isExpiredCompleted, purgeStale, TOMBSTONE_TTL_MS } from './dayTaskPurge';

/** Pure last-writer-wins merges keyed on `updatedAtMs`. Callers own all I/O. */

export { purgeStale, TOMBSTONE_TTL_MS };

export interface RemoteTaskDoc { id: string; data: object }

const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null;
const finitePositive = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;

/** Unified LWW delete rule: newest change wins; tie goes to the delete; unknown tombstones are kept. */
function shouldIncomingWin(local: DayTask | undefined, incoming: DayTask): boolean {
  if (!local) return true;
  if (incoming.updatedAtMs !== local.updatedAtMs) return incoming.updatedAtMs > local.updatedAtMs;
  return Boolean(incoming.deleted) && !local.deleted;
}

/** One inbound Spirc `task:<id>` frame. Returns null when nothing changes. */
export function applySpircTaskDelta(
  all: DayTask[], id: string, payload: object, deleted: boolean, now: number = Date.now(), frameTimestampMs?: number,
): DayTask[] | null {
  const local = all.find((t) => t.id === id);
  if (deleted) {
    // Real delete timestamp from payload or Spirc frame; legacy untimestamped frames tie local or stamp now.
    const deleteTs = finitePositive(Reflect.get(payload, 'updatedAtMs'))
      ?? finitePositive(frameTimestampMs)
      ?? (local ? local.updatedAtMs : now);
    const incoming: DayTask = local
      // `createdAt: 0` marks a reopen withdrawal, which may be spawned again.
      ? { ...local, deleted: true, updatedAtMs: deleteTs, ...(Reflect.get(payload, 'createdAt') === 0 && { createdAt: 0 }) }
      : { ...migrateDayTask(payload, id), id, deleted: true, updatedAtMs: deleteTs };
    if (!shouldIncomingWin(local, incoming)) return null;
    return insertTask(all, incoming);
  }
  if (Reflect.get(payload, 'id') !== id) return null;
  const incoming = migrateDayTask(payload, id);
  if (!shouldIncomingWin(local, incoming)) return null;
  if (isExpiredCompleted(incoming, now)) return local ? all.filter((t) => t.id !== id) : null;
  return insertTask(all, incoming);
}

/**
 * Firestore snapshot vs local state. Firestore never holds tombstones (hard deleteDoc).
 * Legacy remote docs (no `updatedAtMs`, old writers) win. A newer local tombstone stays and its id is
 * returned for re-deletion. A newer local live copy (Spirc ahead of Firestore) stays. Local live ids
 * missing from remote are dropped; local tombstones are kept until the 30-day purge. A `fromCache` snapshot
 * may be partial, so it adds and updates rows but never removes or re-uploads them.
 */
export function mergeFirestoreSnapshot(
  localAll: DayTask[],
  remoteDocs: RemoteTaskDoc[],
  now: number = Date.now(),
  dirtyIds?: ReadonlySet<string>,
  fromCache = false,
): { nextAll: DayTask[]; resurrectedIdsToDelete: string[]; unackedLocalToUpload: DayTask[] } {
  const local = new Map(localAll.map((t) => [t.id, t] as const));
  const seen = new Set<string>();
  const nextAll: DayTask[] = [];
  const resurrectedIdsToDelete: string[] = [];
  const unackedLocalToUpload: DayTask[] = [];
  for (const { id, data } of remoteDocs) {
    seen.add(id);
    const remote = migrateDayTask(data, id);
    const l = local.get(id);
    const remoteWins = !l || typeof Reflect.get(data, 'updatedAtMs') !== 'number'
      || (l.deleted ? remote.updatedAtMs > l.updatedAtMs : l.updatedAtMs <= remote.updatedAtMs);
    const winner = remoteWins ? remote : l;
    if (isExpiredCompleted(winner, now)) {
      resurrectedIdsToDelete.push(id);
      continue;
    }
    nextAll.push(winner);
    if (!remoteWins && l.deleted) resurrectedIdsToDelete.push(id);
  }
  for (const l of localAll) {
    if (seen.has(l.id)) continue;
    if (l.deleted || fromCache) {
      nextAll.push(l);
    } else if (dirtyIds?.has(l.id)) {
      nextAll.push(l);
      unackedLocalToUpload.push(l);
    }
  }
  return { nextAll, resurrectedIdsToDelete, unackedLocalToUpload };
}

export interface BackupMergeResult {
  nextAll: DayTask[];
  changedLive: DayTask[];
  changedTombstones: DayTask[];
  nextLists: string[];
  listsGrew: boolean;
  mergedCount: number;
}

/** Merge-only restore: never wipes. Unknown live rows insert; known rows replace only when strictly newer. */
export function mergeBackupTasks(
  localAll: DayTask[], rows: readonly unknown[] | undefined, lists: readonly unknown[] | undefined,
  localLists: string[], now: number = Date.now(),
): BackupMergeResult {
  let nextAll = localAll;
  const changedLive: DayTask[] = [];
  const changedTombstones: DayTask[] = [];
  for (const row of rows ?? []) {
    if (!isObject(row)) continue;
    const id = Reflect.get(row, 'id');
    if (typeof id !== 'string' || !id) continue;
    const incoming = migrateDayTask(row, id);
    if (!incoming.deleted && !incoming.title.trim()) continue;
    if (isExpiredCompleted(incoming, now)) continue;
    const local = nextAll.find((t) => t.id === id);
    if (!shouldIncomingWin(local, incoming)) continue;
    nextAll = insertTask(nextAll, incoming);
    (incoming.deleted ? changedTombstones : changedLive).push(incoming);
  }
  const nextLists = cleanCustomLists([...localLists, ...(lists ?? [])]);
  return {
    nextAll, changedLive, changedTombstones, nextLists,
    listsGrew: nextLists.some((list) => !localLists.includes(list)),
    mergedCount: changedLive.length + changedTombstones.length,
  };
}
