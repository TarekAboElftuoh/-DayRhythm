import { useSyncExternalStore } from 'react';
import { DISMISSED_KEYS_EVENT } from './alarmOccurrenceGuard';

let version = 0;
const listeners = new Set<() => void>();

function onDismissed(): void {
  version += 1;
  listeners.forEach((l) => l());
}

function subscribe(onChange: () => void): () => void {
  if (listeners.size === 0) window.addEventListener(DISMISSED_KEYS_EVENT, onDismissed);
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) window.removeEventListener(DISMISSED_KEYS_EVENT, onDismissed);
  };
}

/** Bumps whenever a dismissed key is saved, so "القادم" and the capsule refresh at once. */
export function useDismissedKeysVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => 0);
}
