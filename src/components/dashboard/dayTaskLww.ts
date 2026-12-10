import type { DayTask } from '../../types/rhythm/dayTask';
import { DEFAULT_LISTS, insertTask, migrateDayTask, normalizeListName } from './dayTaskModel';

/** Pure last-writer-wins merges keyed on `updatedAtMs`. Callers own all I/O. */

export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface RemoteTaskDoc { id: string; data: object }

const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null;

/** One inbound Spirc `task:<id>` frame. Returns null when nothing changes (ties ignored). */
export function applySpircTaskDelta(all: DayTask[], id: string, payload: object, deleted: boolean): DayTask[] | null {
  const local = all.find((t) => t.id === id);
  if (deleted) {
    if (!local || local.deleted) return null;
    return insertTask(all, { ...local, deleted: true, updatedAtMs: local.updatedAtMs + 1 });
  }
  if (Reflect.get(payload, 'id') !== id) return null;
  const incoming = migrateDayTask(payload, id);
  if (local && incoming.updatedAtMs <= local.updatedAtMs) return null;
  return insertTask(all, incoming);
}

/**
 * Firestore snapshot vs local state. Firestore never holds tombstones (hard deleteDoc).
 * Legacy remote docs (no `updatedAtMs`, old writers) win. A newer local tombstone stays and its id is
 * returned for re-deletion. A newer local live copy (Spirc ahead of Firestore) stays. Local live ids
 * missing from remote are dropped; local tombstones are kept until the 30-day purge.
 */
export function mergeFirestoreSnapshot(
  localAll: DayTask[], remoteDocs: RemoteTaskDoc[]
): { nextAll: DayTask[]; resurrectedIdsToDelete: string[] } {
  const local = new Map(localAll.map((t) => [t.id, t] as const));
  const seen = new Set<string>();
  const nextAll: DayTask[] = [];
  const resurrectedIdsToDelete: string[] = [];
  for (const { id, data } of remoteDocs) {
    seen.add(id);
    const remote = migrateDayTask(data, id);
    const l = local.get(id);
    if (!l || typeof Reflect.get(data, 'updatedAtMs') !== 'number' || l.updatedAtMs <= remote.updatedAtMs) {
      nextAll.push(remote);
      continue;
    }
    nextAll.push(l);
    if (l.deleted) resurrectedIdsToDelete.push(id);
  }
  for (const l of localAll) if (l.deleted && !seen.has(l.id)) nextAll.push(l);
  return { nextAll, resurrectedIdsToDelete };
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
  localAll: DayTask[], rows: readonly unknown[] | undefined, lists: readonly unknown[] | undefined, localLists: string[]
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
    const local = nextAll.find((t) => t.id === id);
    if (local ? incoming.updatedAtMs <= local.updatedAtMs : incoming.deleted) continue;
    nextAll = insertTask(nextAll, incoming);
    (incoming.deleted ? changedTombstones : changedLive).push(incoming);
  }
  const extra = (lists ?? [])
    .filter((l): l is string => typeof l === 'string')
    .map(normalizeListName)
    .filter((l) => l && !DEFAULT_LISTS.includes(l));
  const nextLists = Array.from(new Set([...localLists, ...extra]));
  return {
    nextAll, changedLive, changedTombstones, nextLists,
    listsGrew: nextLists.length > localLists.length,
    mergedCount: changedLive.length + changedTombstones.length,
  };
}

/** Drops tombstones older than 30 days. Returns the same array when nothing expires. */
export function purgeExpiredTombstones(all: DayTask[], nowMs: number): DayTask[] {
  const kept = all.filter((t) => !(t.deleted && nowMs - t.updatedAtMs > TOMBSTONE_TTL_MS));
  return kept.length === all.length ? all : kept;
}
