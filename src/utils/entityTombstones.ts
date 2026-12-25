/**
 * Timestamped tombstones for Spirc entity deletes (`habit`, `med`, `memory`).
 * Pure localStorage persistence on user/sync actions (never on load) + in-memory
 * upsert clock cache so older deletes cannot beat newer edits in the same session.
 */

export type EntityTombstoneKind = 'habit' | 'med' | 'memory';

export const ENTITY_TOMBSTONES_STORAGE_KEY = 'dayrhythm_entity_tombstones_v1';
/** Deletes are remembered by age, so a device back from a long break cannot revive them. */
export const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
/** Ceiling against runaway growth only. */
export const MAX_TOMBSTONES = 2000;

type TombstoneStore = Record<EntityTombstoneKind, Record<string, number>>;

const emptyStore = (): TombstoneStore => ({ habit: {}, med: {}, memory: {} });
const upsertClock = new Map<string, number>();

const clockKey = (kind: EntityTombstoneKind, id: string) => `${kind}:${id}`;

export function finitePositiveMs(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined;
}

function readStore(): TombstoneStore {
  try {
    const raw = JSON.parse(localStorage.getItem(ENTITY_TOMBSTONES_STORAGE_KEY) || '{}') as Record<string, unknown>;
    const out = emptyStore();
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;
    for (const kind of ['habit', 'med', 'memory'] as const) {
      const bucket = raw?.[kind];
      if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) continue;
      for (const [id, ts] of Object.entries(bucket as Record<string, unknown>)) {
        const cleanTs = finitePositiveMs(ts);
        if (id && cleanTs !== undefined && cleanTs >= cutoff) out[kind][id] = cleanTs;
      }
    }
    return out;
  } catch {
    return emptyStore();
  }
}

function writeStore(store: TombstoneStore): void {
  const trimmed = emptyStore();
  const cutoff = Date.now() - TOMBSTONE_TTL_MS;
  for (const kind of ['habit', 'med', 'memory'] as const) {
    const entries = Object.entries(store[kind])
      .filter(([, ts]) => ts >= cutoff)
      .sort((a, b) => a[1] - b[1])
      .slice(-MAX_TOMBSTONES);
    for (const [id, ts] of entries) trimmed[kind][id] = ts;
  }
  try {
    localStorage.setItem(ENTITY_TOMBSTONES_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore storage errors */
  }
}

export function getEntityTombstoneTs(kind: EntityTombstoneKind, id: string): number | undefined {
  return readStore()[kind][id];
}

export function recordEntityTombstone(kind: EntityTombstoneKind, id: string, ts: number): void {
  const store = readStore();
  const prev = store[kind][id] ?? 0;
  store[kind][id] = Math.max(prev, Math.round(ts));
  writeStore(store);
}

export function clearEntityTombstone(kind: EntityTombstoneKind, id: string): void {
  const store = readStore();
  if (!(id in store[kind])) return;
  delete store[kind][id];
  writeStore(store);
}

/**
 * Evaluates an inbound delete frame.
 * Rule: newest change wins; tie goes to the delete; untimestamped legacy deletes apply.
 * Records the tombstone even when no local copy exists.
 */
export function shouldApplyEntityDelete(
  kind: EntityTombstoneKind,
  id: string,
  deleteTs: number | undefined,
  now: number = Date.now(),
): boolean {
  const lastUpsert = upsertClock.get(clockKey(kind, id));
  if (deleteTs !== undefined && lastUpsert !== undefined && deleteTs < lastUpsert) {
    return false;
  }
  const effectiveTs = deleteTs ?? lastUpsert ?? now;
  recordEntityTombstone(kind, id, effectiveTs);
  return true;
}

/**
 * Evaluates an inbound upsert frame against timestamped and legacy tombstones.
 * Returns `'blocked'` if a tombstone is newer or tied (or untimestamped legacy tombstone),
 * `'resurrect'` if a strictly newer upsert clears a tombstone, or `'accept'` otherwise.
 */
export function evaluateEntityUpsert(
  kind: EntityTombstoneKind,
  id: string,
  upsertTs: number | undefined,
  legacyDeletedIds: readonly string[] = [],
): 'blocked' | 'resurrect' | 'accept' {
  const delTs = getEntityTombstoneTs(kind, id);
  if (delTs !== undefined) {
    if (upsertTs !== undefined && upsertTs > delTs) {
      clearEntityTombstone(kind, id);
      upsertClock.set(clockKey(kind, id), upsertTs);
      return 'resurrect';
    }
    return 'blocked';
  }
  if (legacyDeletedIds.includes(id)) return 'blocked';
  if (upsertTs !== undefined) {
    const prev = upsertClock.get(clockKey(kind, id)) ?? 0;
    if (upsertTs > prev) upsertClock.set(clockKey(kind, id), upsertTs);
  }
  return 'accept';
}

export function resetEntityUpsertClock(): void {
  upsertClock.clear();
}
