import type { HydrationMergeInput, HydrationMergeResult } from '../../services/cloudState/types';
import { MAX_DAY_SLOTS, slotLength, waterSlotFromKey, waterSlotFromOpId } from './hydrationDays';

/** Positional stand-ins minted for cups that never had a real tap id. */
const PLACEHOLDER_ID = /^(legacy|loc|init)_/;

/** Cup position an id itself encodes (grid tap `w_<t>_<c>_<idx>` or `w_occ_water_<n>_..`); else undefined. */
export function canonicalCupSlot(id: string): number | undefined {
  return waterSlotFromOpId(id) ?? (id.startsWith('w_occ_') ? waterSlotFromKey(id.slice(6)) : undefined);
}

function normalizeSlotOpIds(slotOpIds: string[] | undefined, cupsLogged: number): string[] {
  if (Array.isArray(slotOpIds) && slotOpIds.length > 0) {
    return slotOpIds.map((id) => (typeof id === 'string' ? id.trim() : ''));
  }
  const count = Math.max(0, Math.min(MAX_DAY_SLOTS, cupsLogged || 0));
  return Array.from({ length: count }, (_, i) => `legacy_s${i}`);
}

function mergeResult(
  dateKey: string,
  targetCups: number,
  ids: string[],
  removed: string[],
  updatedAtMs: number
): HydrationMergeResult {
  const slotOpIds = Array.from({ length: slotLength(targetCups, ids) }, (_, i) => ids[i] || '');
  const slots = slotOpIds.map(Boolean);
  return {
    dateKey,
    targetCups,
    cupsLogged: slots.filter(Boolean).length,
    slots,
    slotOpIds,
    removedOpIds: removed.slice(-80),
    updatedAtMs,
  };
}

/**
 * Conflict-free hydration state merger (2P-Set by cup slot opId):
 * - Simultaneous cup taps on PC & Mobile generate distinct opIds and union cleanly without losing a cup.
 * - Explicit cup unchecks add their opId to removedOpIds tombstones so stale caches never resurrect them.
 * - Legacy snapshots without slotOpIds fall back cleanly when timestamps advance.
 * - A cup held at different positions on the two sides settles on the same slot on both devices:
 *   the position its id encodes, else the lower position (already-split devices heal on sync).
 * - `local` owns the target; only cups sync.
 */
export function mergeHydrationTodaySlots(
  local: HydrationMergeInput,
  remote: HydrationMergeInput
): HydrationMergeResult {
  const targetCups = Math.max(1, Math.min(40, local.targetCups || remote.targetCups || 13));
  const localTs = local.updatedAtMs || 0;
  const remoteTs = remote.updatedAtMs || 0;
  const updatedAtMs = Math.max(localTs, remoteTs);

  if (remote.dateKey && local.dateKey && remote.dateKey !== local.dateKey) {
    // The later date wins; an older snapshot never rolls the day backwards.
    const newer = remote.dateKey > local.dateKey ? remote : local;
    return mergeResult(
      newer.dateKey,
      targetCups,
      normalizeSlotOpIds(newer.slotOpIds, newer.cupsLogged),
      newer.removedOpIds || [],
      updatedAtMs
    );
  }

  const removedSet = new Set<string>([...(local.removedOpIds || []), ...(remote.removedOpIds || [])]);
  const merged: string[] = [];
  const usedIds = new Set<string>();
  const place = (index: number, id: string) => {
    while (merged.length <= index) merged.push('');
    merged[index] = id;
    usedIds.add(id);
  };
  const placeAtOrGap = (index: number, id: string) => {
    if (!merged[index]) return place(index, id);
    const gap = merged.indexOf('');
    place(gap === -1 ? merged.length : gap, id);
  };

  const localIds = normalizeSlotOpIds(local.slotOpIds, local.cupsLogged);
  const remoteIds = normalizeSlotOpIds(remote.slotOpIds, remote.cupsLogged);
  const live = (id: string) => Boolean(id) && !removedSet.has(id);
  const remoteAt = new Map<string, number>();
  remoteIds.forEach((id, i) => { if (live(id) && !remoteAt.has(id)) remoteAt.set(id, i); });
  const localAt = new Map<string, number>();
  localIds.forEach((id, i) => { if (live(id) && !localAt.has(id)) localAt.set(id, i); });

  // 1. Cups both sides agree on keep their slot (identical on both devices).
  const split: string[] = [];
  localAt.forEach((i, id) => {
    const j = remoteAt.get(id);
    if (j === i) place(i, id);
    else if (j !== undefined) split.push(id);
  });

  // 2. Same cup at different slots: settle by sorted id, independent of which side is local.
  split.sort().forEach((id) => {
    const i = localAt.get(id) as number;
    const j = remoteAt.get(id) as number;
    const canon = canonicalCupSlot(id);
    const target = [canon, Math.min(i, j), Math.max(i, j)].find((x) => x !== undefined && !merged[x]);
    if (target !== undefined) place(target, id);
    else placeAtOrGap(merged.length, id);
  });

  // 3. Local-only opIds keep their exact positions
  localAt.forEach((i, id) => { if (!usedIds.has(id)) placeAtOrGap(i, id); });

  // 4. Union remote-only opIds (same position if free, else the first empty one)
  remoteIds.forEach((id, i) => {
    if (!live(id) || usedIds.has(id)) return;
    // A placeholder only means "a cup in this position": never count it twice.
    if (PLACEHOLDER_ID.test(id) && (merged[i] || usedIds.size >= remote.cupsLogged)) return;
    placeAtOrGap(i, id);
  });

  // 4b. A placeholder only means "a cup": beside a real cup it never counts past what either side logged.
  const ceiling = Math.max(local.cupsLogged || 0, remote.cupsLogged || 0);
  for (let i = merged.length - 1; i >= 0 && usedIds.size > ceiling; i--) {
    if (!merged[i] || !PLACEHOLDER_ID.test(merged[i]) || !merged.some((id) => id && !PLACEHOLDER_ID.test(id))) continue;
    usedIds.delete(merged[i]);
    removedSet.add(merged[i]);
    merged[i] = '';
  }

  // 5. Legacy decrement (older client uncheck without opIds, strictly newer timestamp)
  const remoteHasNoOpIds = !Array.isArray(remote.slotOpIds) || remote.slotOpIds.length === 0;
  if (remoteHasNoOpIds && remoteTs > localTs + 1500 && remote.cupsLogged < usedIds.size) {
    let toRemove = usedIds.size - Math.max(0, remote.cupsLogged);
    for (let i = merged.length - 1; i >= 0 && toRemove > 0; i--) {
      if (merged[i]) {
        removedSet.add(merged[i]);
        merged[i] = '';
        toRemove--;
      }
    }
  }

  return mergeResult(local.dateKey || remote.dateKey, targetCups, merged, Array.from(removedSet), updatedAtMs);
}
