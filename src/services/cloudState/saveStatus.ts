/** Real state of the settings save queue. Changes only when retries run out, and when a save recovers. */
import type { PersistStatus } from './persistQueue';

export const CLOUD_SAVE_STATUS_EVENT = 'dayrhythm:cloud-save-status';

let current: PersistStatus = { lastConfirmedSavedAt: null, consecutiveFailures: 0, exhausted: false };

export const getSaveStatus = (): PersistStatus => current;

export function publishSaveStatus(status: PersistStatus): void {
  current = status;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CLOUD_SAVE_STATUS_EVENT, { detail: status }));
  }
}

export function subscribeSaveStatus(onChange: () => void): () => void {
  window.addEventListener(CLOUD_SAVE_STATUS_EVENT, onChange);
  return () => window.removeEventListener(CLOUD_SAVE_STATUS_EVENT, onChange);
}
