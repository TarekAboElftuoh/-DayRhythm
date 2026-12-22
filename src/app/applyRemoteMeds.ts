/** Applies another device's medication list, merging dose logs instead of replacing them. */
import type React from 'react';
import { sanitizeMedicationItem } from '../firebase/medSanitizers';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import {
  loadDeletedMedicationIds, loadMedicationsUpdatedAt, MEDS_DELETED_IDS_STORAGE_KEY, MEDS_STORAGE_KEY,
  MEDS_UPDATED_AT_STORAGE_KEY,
} from '../hooks/medications/storage';
import { hasUnseenDoses, mergeMedDoses } from '../hooks/medications/doseMerge';
import { DEFAULT_TZ, getDateIsoInTimeZone } from '../engines/prayerEngine';
import type { MedicationItem } from '../types/dayrhythm';

export const MEDS_MERGED_EVENT = 'dayrhythm:meds-merged';

/** Stamps the merged list as newest and asks the sync writer to send it back. */
export function announceMergedMeds(remoteUpdatedAt: number): void {
  const next = Math.max(Date.now(), remoteUpdatedAt + 1, loadMedicationsUpdatedAt() + 1);
  try { localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(next)); } catch { /* ignore */ }
  if (typeof window !== 'undefined') window.dispatchEvent?.(new Event(MEDS_MERGED_EVENT));
}

/** Merges two copies, then refills safety fields the winner's app version did not send. */
export function mergeKeepingLocal(base: MedicationItem, other: MedicationItem, local?: MedicationItem): MedicationItem {
  const merged = mergeMedDoses(base, other, getDateIsoInTimeZone(DEFAULT_TZ));
  // An emptied ledger must stay empty, or the refill would bring an undone dose back.
  return sanitizeMedicationItem(local?.doseLedger && !merged.doseLedger ? { ...merged, doseLedger: {} } : merged, local);
}

export interface ApplyRemoteMedsCtx {
  medicationsRef: React.MutableRefObject<MedicationItem[]>;
  setMedications: React.Dispatch<React.SetStateAction<MedicationItem[]>>;
}

export function applyRemoteMeds(remote: SyncedRhythmPayload, ctx: ApplyRemoteMedsCtx): void {
  const meta = remote as {
    medications?: MedicationItem[]; medicationsUpdatedAt?: number; deletedMedicationIds?: string[]; updatedAtMs?: number;
  };
  if (!Array.isArray(meta.medications)) return;
  const remoteAt = typeof meta.medicationsUpdatedAt === 'number' ? meta.medicationsUpdatedAt
    : typeof meta.updatedAtMs === 'number' ? meta.updatedAtMs : 0;
  const localAt = loadMedicationsUpdatedAt();
  const deleted = Array.from(new Set([
    ...loadDeletedMedicationIds(), ...(Array.isArray(meta.deletedMedicationIds) ? meta.deletedMedicationIds : []),
  ])).slice(-100);
  try { localStorage.setItem(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(deleted)); } catch { /* ignore */ }
  const local = ctx.medicationsRef.current;
  // Sanitized on its own: inheriting this device's ledger would hide what the sender has not seen.
  const incoming = meta.medications.map((med) => sanitizeMedicationItem(med));
  const remoteWins = (remoteAt === 0 && localAt === 0 && !(incoming.length === 0 && local.length > 0))
    || (remoteAt > 0 && remoteAt >= localAt);
  // An untouched local list (no timestamp) holds only defaults: nothing of the user's to merge.
  const both = localAt > 0 && remoteAt > 0;
  const primary = remoteWins ? incoming : local;
  const secondary = remoteWins ? local : incoming;
  const oneSided = both ? secondary.filter((med) => !primary.some((o) => o.id === med.id)) : [];
  const next = [...primary, ...oneSided]
    .filter((med) => !deleted.includes(med.id))
    .map((med) => {
      const mine = local.find((l) => l.id === med.id);
      const other = secondary.find((o) => o.id === med.id);
      return both && other && other !== med ? mergeKeepingLocal(med, other, mine) : sanitizeMedicationItem(med, mine);
    });
  const sig = JSON.stringify(next);
  if (sig !== JSON.stringify(local)) {
    ctx.medicationsRef.current = next;
    ctx.setMedications(next);
    try {
      localStorage.setItem(MEDS_STORAGE_KEY, sig);
      if (remoteWins && remoteAt > 0) localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(remoteAt));
    } catch { /* ignore */ }
  }
  // Write back when the sender lacks something, or this newer list just took doses from an older one.
  const unseen = next.some((med) => {
    const theirs = incoming.find((o) => o.id === med.id);
    const mine = local.find((o) => o.id === med.id);
    if (!theirs) return Object.keys(med.doseStamps ?? {}).length > 0;
    return hasUnseenDoses(med, theirs) || (!remoteWins && mine !== undefined && hasUnseenDoses(med, mine));
  });
  if (both && unseen) announceMergedMeds(remoteAt);
}
