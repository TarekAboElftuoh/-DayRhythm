import { sanitizeDynamicHabit, sanitizeMedicationItem } from '../firebase';
import type { DynamicHabit, MedicationItem } from '../types/dayrhythm';
import { reissueDeletedHabitIds } from '../utils/deletedHabits';
import { mergeHabit } from '../utils/habitMerge';
import { mergeMedDoses } from './medications/doseMerge';
import { loadDeletedMedicationIds, MEDS_DELETED_IDS_STORAGE_KEY, MEDS_UPDATED_AT_STORAGE_KEY } from './medications/storage';

function mergeById<T extends { id: string }>(
  local: T[], rows: unknown[], sanitize: (row: Partial<T>) => T,
  merge: (current: T, incoming: T) => T,
  prepareNew?: (items: T[]) => T[],
): T[] {
  const items = new Map(local.map(item => [item.id, item]));
  const additions = new Map<string, T>();
  for (const row of rows) {
    if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'string' || !row.id.trim()) continue;
    const incoming = sanitize(row as Partial<T>);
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

export function recordMedicationRestore(restored: MedicationItem[]) {
  const restoredIds = new Set(restored.map(m => m.id));
  const remainingDeleted = loadDeletedMedicationIds().filter(id => !restoredIds.has(id));
  try {
    localStorage.setItem(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(remainingDeleted));
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(Date.now()));
  } catch { /* Storage unavailable. */ }
}
