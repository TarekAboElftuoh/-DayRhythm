import type { HydrationDayLog } from '../../types/dayrhythm';
import type { HydrationMergeInput, HydrationMergeResult } from '../../services/cloudState/types';

/**
 * Pure water-day logic. The plan owns a day's target; logged cups are never dropped when that
 * target lowers, so a strip may be longer than its target (11 of 9).
 */

export const MAX_DAY_SLOTS = 80;
/** Positional stand-ins minted for cups that never had a real tap id. */
const PLACEHOLDER_ID = /^(legacy|loc|init)_/;

function slotLength(target: number, filled: ReadonlyArray<unknown>): number {
  let last = filled.length;
  while (last > 0 && !filled[last - 1]) last--;
  return Math.min(MAX_DAY_SLOTS, Math.max(1, target, last));
}

/** Cup buttons to draw: the target, extended to the last logged cup (11 of 9 draws 11). */
export function cupViewCount(targetCups: number, slots: ReadonlyArray<unknown>): number {
  return slotLength(targetCups, slots);
}

/** One id per strip position, '' when empty. */
export function dayCupIds(day: HydrationDayLog): string[] {
  return day.slots.map((filled, i) => (filled ? day.slotOpIds?.[i] || `loc_s${i}` : ''));
}

export function withCupIds(day: HydrationDayLog, ids: string[], target = day.targetCups): HydrationDayLog {
  const slotOpIds = Array.from({ length: slotLength(target, ids) }, (_, i) => ids[i] || '');
  const slots = slotOpIds.map(Boolean);
  return { ...day, targetCups: target, slots, slotOpIds, cupsLogged: slots.filter(Boolean).length };
}

export function resizeDayToTarget(day: HydrationDayLog, target: number): HydrationDayLog {
  if (day.targetCups === target && day.slots.length === slotLength(target, day.slots)) return day;
  return withCupIds(day, dayCupIds(day), target);
}

export function waterSlotFromKey(key?: string | null): number | undefined {
  if (!key) return undefined;
  const modern = /^water_(\d+)_\d{4}-\d{2}-\d{2}_\d+$/.exec(key);
  const legacy = /^water_\d{4}-\d{2}-\d{2}_(\d+)$/.exec(key);
  const cup = Number(modern?.[1] ?? legacy?.[1]);
  return Number.isSafeInteger(cup) && cup >= 1 ? cup - 1 : undefined;
}

/** Cup position baked into a grid-tap opId (`w_<time>_<client>_<index>`); undefined for keyed/alert ids. */
export function waterSlotFromOpId(opId?: string | null): number | undefined {
  const m = opId && !opId.startsWith('w_occ_') ? /^w_[0-9a-z]+_.*_(\d{1,2})$/.exec(opId) : null;
  const slot = m ? Number(m[1]) : NaN;
  return slot < MAX_DAY_SLOTS ? slot : undefined;
}

/** Deterministic cup opId for a keyed hydration alert so multi-path taps converge on one cup. */
export function waterAlertOpId(alertKey?: string | null): string | undefined {
  const clean = typeof alertKey === 'string' ? alertKey.trim() : '';
  return clean && clean !== 'water' && clean !== 'all' ? `w_occ_${clean}` : undefined;
}

/** Logs one cup, at `slotIndex` when that cup is free; a repeated (or removed) id returns the same day. */
export function addCupToDay(day: HydrationDayLog, opId: string, slotIndex?: number): HydrationDayLog {
  if (day.slotOpIds?.includes(opId) || day.removedOpIds?.includes(opId)) return day;
  const ids = dayCupIds(day);
  const gap = ids.indexOf('');
  const wanted = slotIndex !== undefined && Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex < MAX_DAY_SLOTS && !ids[slotIndex];
  const index = wanted ? slotIndex : gap === -1 ? ids.length : gap;
  if (index >= MAX_DAY_SLOTS) return day;
  ids[index] = opId;
  return withCupIds(day, ids);
}

export function toggleCupInDay(day: HydrationDayLog, index: number, newOpId: string): HydrationDayLog {
  const ids = dayCupIds(day);
  const removed = new Set(day.removedOpIds || []);
  const oldId = ids[index];
  if (oldId) removed.add(oldId);
  else removed.delete(newOpId);
  ids[index] = oldId ? '' : newOpId;
  return { ...withCupIds(day, ids), removedOpIds: Array.from(removed).slice(-80) };
}

/** Value equality (timestamps excluded) so repeat taps and cloud echoes don't re-save. */
export function sameHydrationDay(a: HydrationDayLog, b: HydrationDayLog): boolean {
  if (a === b) return true;
  const idsA = dayCupIds(a);
  const idsB = dayCupIds(b);
  return (
    a.dateKey === b.dateKey &&
    a.targetCups === b.targetCups &&
    a.cupsLogged === b.cupsLogged &&
    idsA.length === idsB.length &&
    idsA.every((id, i) => id === idsB[i]) &&
    (a.removedOpIds || []).join() === (b.removedOpIds || []).join()
  );
}

// ---------------------------------------------------------------- dates

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function addDaysIso(iso: string, days: number): string {
  const m = ISO_DATE.exec(iso);
  if (!m) return iso;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days)).toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}

/** Old saves keyed past days "day-N": date them by position back from the newest entry. */
export function withRealDateKeys(history: HydrationDayLog[], fallbackLastIso: string): HydrationDayLog[] {
  if (history.every((d) => ISO_DATE.test(d.dateKey))) return history;
  const lastKey = history[history.length - 1].dateKey;
  const lastIso = ISO_DATE.test(lastKey) ? lastKey : fallbackLastIso;
  return history.map((d, i) =>
    ISO_DATE.test(d.dateKey) ? d : { ...d, dateKey: addDaysIso(lastIso, i - (history.length - 1)) }
  );
}

export function emptyHydrationDay(dateKey: string, labelAr: string, targetCups: number): HydrationDayLog {
  return { dateKey, labelAr, cupsLogged: 0, targetCups, slots: Array.from({ length: targetCups }, () => false) };
}

// ---------------------------------------------------------------- merge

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

  // 1. Local non-tombstoned opIds keep their exact positions
  normalizeSlotOpIds(local.slotOpIds, local.cupsLogged).forEach((id, i) => {
    if (id && !removedSet.has(id) && !usedIds.has(id)) place(i, id);
  });

  // 2. Union remote opIds (same position if free, else the first empty one)
  normalizeSlotOpIds(remote.slotOpIds, remote.cupsLogged).forEach((id, i) => {
    if (!id || removedSet.has(id) || usedIds.has(id)) return;
    // A placeholder only means "a cup in this position": never count it twice.
    if (PLACEHOLDER_ID.test(id) && (merged[i] || usedIds.size >= remote.cupsLogged)) return;
    if (!merged[i]) return place(i, id);
    const gap = merged.indexOf('');
    place(gap === -1 ? merged.length : gap, id);
  });

  // 3. Legacy decrement (older client uncheck without opIds, strictly newer timestamp)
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
