import { useSyncExternalStore, type SetStateAction } from 'react';
import { getSaveStatus, subscribeSaveStatus } from '../../services/cloudState/saveStatus';

/** Live sync status, outside React state so a background transition re-renders only the parts that show it. */
interface SyncFlags {
  firestoreSynced: boolean;
  googleDriveSynced: boolean;
  isSyncingGoogleDrive: boolean;
  /** Goes up once per live change, for the pulse dot. */
  syncPulseSeq: number;
  googleLastSyncedIso: string;
}

export interface SyncStatus extends SyncFlags {
  /** Firestore or Drive has confirmed. */
  isSynced: boolean;
  /** Both come from the save queue (`saveStatus.ts`), which stays their only owner. */
  lastConfirmedSavedAt: number | null;
  syncErrorState: 'none' | 'save_failed';
}

const INITIAL: SyncFlags = {
  firestoreSynced: false, googleDriveSynced: false, isSyncingGoogleDrive: false, syncPulseSeq: 0, googleLastSyncedIso: '',
};

let flags = INITIAL;
const listeners = new Set<() => void>();

export function getSyncStatus(): SyncStatus {
  const { exhausted, lastConfirmedSavedAt } = getSaveStatus();
  return {
    ...flags,
    isSynced: flags.firestoreSynced || flags.googleDriveSynced,
    lastConfirmedSavedAt,
    syncErrorState: exhausted ? 'save_failed' : 'none',
  };
}

/** A fresh app mount starts disconnected. Runs during render, so it must not notify. */
export function resetSyncStatus(): void { flags = INITIAL; }

function setterFor<K extends keyof SyncFlags>(key: K) {
  return (action: SetStateAction<SyncFlags[K]>): void => {
    const prev = flags[key];
    const next = typeof action === 'function' ? action(prev) : action;
    if (Object.is(prev, next)) return;
    flags = { ...flags, [key]: next };
    for (const listener of [...listeners]) listener();
  };
}

export const setFirestoreSynced = setterFor('firestoreSynced');
export const setGoogleDriveSynced = setterFor('googleDriveSynced');
export const setIsSyncingGoogleDrive = setterFor('isSyncingGoogleDrive');
export const setGoogleLastSyncedIso = setterFor('googleLastSyncedIso');
const setSyncPulseSeq = setterFor('syncPulseSeq');
export const triggerSyncPulse = (): void => setSyncPulseSeq((n) => n + 1);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const offSave = subscribeSaveStatus(listener);
  return () => {
    listeners.delete(listener);
    offSave();
  };
}

/** Reads one field: the component re-renders only when that field changes. Never call it from the app root's hooks. */
export function useSyncStatus<T extends string | number | boolean | null>(select: (status: SyncStatus) => T): T {
  const read = () => select(getSyncStatus());
  return useSyncExternalStore(subscribe, read, read);
}
