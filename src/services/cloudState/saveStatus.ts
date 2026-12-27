/** Real state of the settings save queue. Changes only when retries run out, and when a save recovers. */
import type { PersistStatus } from './persistQueue';

export const CLOUD_SAVE_STATUS_EVENT = 'dayrhythm:cloud-save-status';

const EMPTY: PersistStatus = { lastConfirmedSavedAt: null, consecutiveFailures: 0, exhausted: false };
let current = EMPTY;
let owner: string | null = null;

export const getSaveStatus = (): PersistStatus => current;

function set(status: PersistStatus): void {
  current = status;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CLOUD_SAVE_STATUS_EVENT, { detail: status }));
  }
}

/** One account at a time: switching or signing out forgets the previous account's failures. */
export function selectSaveStatusOwner(uid: string | null, status: PersistStatus = EMPTY): void {
  if (uid === owner) return;
  owner = uid;
  set(status);
}

export function publishSaveStatus(uid: string, status: PersistStatus): void {
  if (uid === owner) set(status);
}

export function subscribeSaveStatus(onChange: () => void): () => void {
  window.addEventListener(CLOUD_SAVE_STATUS_EVENT, onChange);
  return () => window.removeEventListener(CLOUD_SAVE_STATUS_EVENT, onChange);
}
