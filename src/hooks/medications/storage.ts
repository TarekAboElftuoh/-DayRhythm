import { DEFAULT_MEDICATIONS, sanitizeMedicationItem } from '../../firebase';
import type { MedicationItem } from '../../types/dayrhythm';
import { storedRows } from '../../utils/corruptCopy';
import { MAX_TOMBSTONES, TOMBSTONE_TTL_MS } from '../../utils/entityTombstones';

export const MEDS_STORAGE_KEY = 'dayrhythm_medications_v1';
export const MEDS_UPDATED_AT_STORAGE_KEY = 'dayrhythm_medications_updated_at_v1';
export const MEDS_DELETED_IDS_STORAGE_KEY = 'dayrhythm_deleted_medication_ids_v1';
/** `{ id: ms }`: when this device first synced each deleted id. The id list itself stays `string[]`. */
export const MEDS_DELETED_AT_STORAGE_KEY = 'dayrhythm_deleted_medication_at_v1';

function readDeletedIds(): string[] {
  try {
    const raw = localStorage.getItem(MEDS_DELETED_IDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0);
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function readDeletedAt(): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(MEDS_DELETED_AT_STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed as Record<string, number> : {};
  } catch {
    return {};
  }
}

/** Deleted ids still remembered. An id not yet stamped is kept. Read-only. */
export function loadDeletedMedicationIds(): string[] {
  const deletedAt = readDeletedAt();
  const cutoff = Date.now() - TOMBSTONE_TTL_MS;
  return readDeletedIds().filter((id) => !(deletedAt[id] < cutoff)).slice(-MAX_TOMBSTONES);
}

/** Sync-time only: starts the 90-day clock for new ids and forgets ids that left the list. */
function stampDeletedMedicationIds(): void {
  const before = readDeletedAt();
  const now = Date.now();
  const next = Object.fromEntries(readDeletedIds().map((id) => [id, before[id] ?? now]));
  if (JSON.stringify(next) === JSON.stringify(before)) return;
  try {
    localStorage.setItem(MEDS_DELETED_AT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function loadMedicationsUpdatedAt(): number {
  try {
    const raw = Number(localStorage.getItem(MEDS_UPDATED_AT_STORAGE_KEY) || 0);
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  } catch {
    return 0;
  }
}

export function loadSavedMedications(): MedicationItem[] {
  const deletedSet = new Set(loadDeletedMedicationIds());
  try {
    const raw = localStorage.getItem(MEDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return storedRows(parsed)
          .map((m) => sanitizeMedicationItem(m))
          .filter((m) => !deletedSet.has(m.id));
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_MEDICATIONS.filter((m) => !deletedSet.has(m.id));
}

/** Outgoing sync fields. Pass `withList` only when the same payload carries the medications list. */
export function medSyncFields(withList: boolean): { deletedMedicationIds: string[]; medicationsUpdatedAt?: number } {
  stampDeletedMedicationIds();
  const medicationsUpdatedAt = withList ? loadMedicationsUpdatedAt() : 0;
  return {
    deletedMedicationIds: loadDeletedMedicationIds(),
    ...(medicationsUpdatedAt > 0 ? { medicationsUpdatedAt } : {}),
  };
}

