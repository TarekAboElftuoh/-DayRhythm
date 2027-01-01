import type { HydrationDayLog } from '../../types/dayrhythm';

/**
 * Pure water-day logic. The plan owns a day's target; logged cups are never dropped when that
 * target lowers, so a strip may be longer than its target (11 of 9).
 */

export const MAX_DAY_SLOTS = 80;

export function slotLength(target: number, filled: ReadonlyArray<unknown>): number {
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

export function withCupIds(day: HydrationDayLog, ids: string[], target = day.targetCups, cupMl?: number[]): HydrationDayLog {
  const len = slotLength(target, ids);
  const slotOpIds = Array.from({ length: len }, (_, i) => ids[i] || '');
  const slots = slotOpIds.map(Boolean);
  const nextCupMl = cupMl ?? day.slotCupMl;
  const slotCupMl = nextCupMl
    ? Array.from({ length: len }, (_, i) => (slots[i] ? (nextCupMl[i] && nextCupMl[i] > 0 ? nextCupMl[i] : 0) : 0))
    : undefined;
  return { ...day, targetCups: target, slots, slotOpIds, ...(slotCupMl ? { slotCupMl } : {}), cupsLogged: slots.filter(Boolean).length };
}

/** Total ml logged for a day, preserving each cup's own size when cupSizeMl changed mid-day. */
export function loggedHydrationMl(day: HydrationDayLog, fallbackCupMl: number): number {
  let total = 0;
  for (let i = 0; i < day.slots.length; i += 1) {
    if (!day.slots[i]) continue;
    const ml = day.slotCupMl?.[i];
    total += typeof ml === 'number' && Number.isFinite(ml) && ml > 0 ? ml : fallbackCupMl;
  }
  return total;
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
export function addCupToDay(day: HydrationDayLog, opId: string, slotIndex?: number, cupSizeMl?: number): HydrationDayLog {
  if (day.slotOpIds?.includes(opId) || day.removedOpIds?.includes(opId)) return day;
  const ids = dayCupIds(day);
  const gap = ids.indexOf('');
  const wanted = slotIndex !== undefined && Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex < MAX_DAY_SLOTS && !ids[slotIndex];
  const index = wanted ? slotIndex : gap === -1 ? ids.length : gap;
  if (index >= MAX_DAY_SLOTS) return day;
  ids[index] = opId;
  const cupMl = cupSizeMl && cupSizeMl > 0 ? [...(day.slotCupMl ?? Array.from({ length: ids.length }, () => 0))] : day.slotCupMl ? [...day.slotCupMl] : undefined;
  if (cupMl && cupSizeMl && cupSizeMl > 0) cupMl[index] = Math.round(cupSizeMl);
  return withCupIds(day, ids, day.targetCups, cupMl);
}

export function toggleCupInDay(day: HydrationDayLog, index: number, newOpId: string, cupSizeMl?: number): HydrationDayLog {
  const ids = dayCupIds(day);
  const removed = new Set(day.removedOpIds || []);
  const oldId = ids[index];
  if (oldId) removed.add(oldId);
  else removed.delete(newOpId);
  ids[index] = oldId ? '' : newOpId;
  const cupMl = day.slotCupMl || (!oldId && cupSizeMl && cupSizeMl > 0)
    ? [...(day.slotCupMl ?? Array.from({ length: ids.length }, () => 0))]
    : undefined;
  if (cupMl) cupMl[index] = oldId ? 0 : (cupSizeMl && cupSizeMl > 0 ? Math.round(cupSizeMl) : 0);
  return { ...withCupIds(day, ids, day.targetCups, cupMl), removedOpIds: Array.from(removed).slice(-80) };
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
