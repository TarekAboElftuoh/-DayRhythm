import { sanitizeDynamicHabit, sanitizeMedicationItem } from '../firebase';
import type { DynamicHabit, HydrationDayLog, MedicationItem } from '../types/dayrhythm';
import { reissueDeletedHabitIds } from '../utils/deletedHabits';
import { mergeHabit } from '../utils/habitMerge';
import { dayCupIds, withCupIds } from '../engines/hydration/hydrationDays';
import { keepDoseHistory } from './backupDoseHistory';
import { mergeMedDoses } from './medications/doseMerge';
import { loadDeletedMedicationIds, MEDS_DELETED_IDS_STORAGE_KEY, MEDS_UPDATED_AT_STORAGE_KEY } from './medications/storage';
import { MAX_TOMBSTONES } from '../utils/entityTombstones';

export type RestoreMode = 'merge' | 'replace';

const rowsWithId = <T,>(rows: unknown[]) => rows.filter((row): row is Partial<T> =>
  Boolean(row && typeof row === 'object' && 'id' in row && typeof row.id === 'string' && row.id.trim()));

function mergeById<T extends { id: string }>(
  local: T[], rows: unknown[], sanitize: (row: Partial<T>) => T,
  merge: (current: T, incoming: T) => T,
  prepareNew?: (items: T[]) => T[],
): T[] {
  const items = new Map(local.map(item => [item.id, item]));
  const additions = new Map<string, T>();
  for (const row of rowsWithId<T>(rows)) {
    const incoming = sanitize(row);
    const target = items.has(incoming.id) ? items : additions;
    const current = target.get(incoming.id);
    target.set(incoming.id, current ? merge(current, incoming) : incoming);
  }
  const added = [...additions.values()];
  return [...items.values(), ...(prepareNew ? prepareNew(added) : added)];
}

export function restoreMedications(local: MedicationItem[], rows: unknown, today: string) {
  if (!Array.isArray(rows)) return local;
  // Only doses carry edit timestamps. Keep the device's schedule and settings on matching IDs.
  return mergeById(local, rows, sanitizeMedicationItem, (current, incoming) => mergeMedDoses(current, incoming, today));
}

export function restoreHabits(local: DynamicHabit[], rows: unknown) {
  if (!Array.isArray(rows)) return local;
  return mergeById(local, rows, sanitizeDynamicHabit, mergeHabit, reissueDeletedHabitIds);
}

/** Merge mode for items without edit stamps: the device copy wins, unknown ids are added. */
export function addMissingById<T extends { id: string }>(
  local: T[], incoming: T[], combine: (mine: T, theirs: T) => T = (mine) => mine,
): T[] {
  const file = new Map(incoming.map((item) => [item.id, item]));
  const known = new Set(local.map((item) => item.id));
  return [
    ...local.map((item) => { const other = file.get(item.id); return other ? combine(item, other) : item; }),
    ...[...file.values()].filter((item) => !known.has(item.id)),
  ];
}

/** A file list replaces the device list only when it is a real list (empty, or with readable rows). */
const replaceableRows = <T,>(rows: unknown): Partial<T>[] | null => {
  if (!Array.isArray(rows)) return null;
  const valid = rowsWithId<T>(rows);
  return rows.length > 0 && valid.length === 0 ? null : valid;
};

/** Past any stamp already on the device, so the restored definition is not reverted by the next sync. */
const stampAfter = (previous: unknown, now: number) =>
  Math.max(now, (typeof previous === 'number' ? previous : 0) + 1);

/** Schedules and settings come from the file. Dose history is not part of them, so none of it is dropped. */
export function replaceMedications(local: MedicationItem[], rows: unknown, today: string, now = Date.now()) {
  const valid = replaceableRows<MedicationItem>(rows);
  if (!valid) return local;
  return valid.map((row) => {
    const file = sanitizeMedicationItem(row);
    const mine = local.find((m) => m.id === file.id) as (MedicationItem & { editedAtMs?: number }) | undefined;
    const next = mine ? keepDoseHistory(file, mine, today) : file;
    return { ...next, editedAtMs: stampAfter(mine?.editedAtMs, now) };
  });
}

export function replaceHabits(local: DynamicHabit[], rows: unknown, now = Date.now()) {
  const valid = replaceableRows<DynamicHabit>(rows);
  if (!valid) return local;
  return reissueDeletedHabitIds(valid.map((row) => sanitizeDynamicHabit(row))).map((file) => {
    const mine = local.find((h) => h.id === file.id);
    const stamped = { ...file, editedAtMs: stampAfter(mine?.editedAtMs, now) };
    return mine ? mergeHabit(stamped, mine) : stamped;
  });
}

/** Water is a log: in both modes a day never loses cups that either copy holds. */
export function restoreHydration(local: HydrationDayLog[], rows: unknown, now = Date.now()): HydrationDayLog[] {
  if (!Array.isArray(rows)) return local;
  const file = new Map((rows as HydrationDayLog[])
    .filter((d) => d && typeof d.dateKey === 'string' && Array.isArray(d.slots))
    .map((d) => [d.dateKey, d]));
  return local.map((day) => {
    const other = file.get(day.dateKey);
    if (!other) return day;
    const mine = dayCupIds(day);
    const theirs = dayCupIds(other);
    const removed = new Set(day.removedOpIds ?? []);
    // A cup removed here would be dropped again by sync, so a restored one needs a new id.
    const fresh = (i: number) => `w_${now.toString(36)}_restore_${i}`;
    const ids = Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) =>
      mine[i] || (theirs[i] && (removed.has(theirs[i]) ? fresh(i) : theirs[i])) || '');
    let missing = Math.max(day.cupsLogged, Number(other.cupsLogged) || 0) - ids.filter(Boolean).length;
    for (let i = 0; i < ids.length && missing > 0; i += 1) {
      if (!ids[i]) { ids[i] = fresh(i); missing -= 1; }
    }
    const next = withCupIds(day, ids);
    return next.cupsLogged > day.cupsLogged ? { ...next, hydrationUpdatedAtMs: now } : day;
  });
}

/** Clears tombstones for restored ids and records them for ids a replace removed. */
export function recordMedicationRestore(restored: MedicationItem[], removedIds: string[] = []) {
  const restoredIds = new Set(restored.map(m => m.id));
  const deleted = [...loadDeletedMedicationIds().filter(id => !restoredIds.has(id)), ...removedIds];
  try {
    localStorage.setItem(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify([...new Set(deleted)].slice(-MAX_TOMBSTONES)));
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(Date.now()));
  } catch { /* Storage unavailable. */ }
}
