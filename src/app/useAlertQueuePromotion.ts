import { useEffect, useRef } from 'react';
import type React from 'react';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { isWindowsWebView } from './alertMatch';
import { queuedAlertCount, takeNextAlert, type QueuedAlertEntry } from './alertQueue';

/** Lets a trailing native callback for the closed card land before the next card takes the screen. */
const PROMOTE_DELAY_MS = 400;
/** The Windows card reports its own timeout; this only covers a card that never reports back. */
const WINDOWS_WATCHDOG_SLACK_MS = 10_000;

export function useAlertQueuePromotion(
  persistentAlert: PersistentAlertItem | null,
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>,
  activeRef: React.MutableRefObject<PersistentAlertItem | null>,
  present: (entry: QueuedAlertEntry) => void
): void {
  const presentRef = useRef(present);
  presentRef.current = present;

  // Every close path (Done, X, snooze, remote, charge unplug) ends in "no card": promote from here.
  useEffect(() => {
    if (persistentAlert || queuedAlertCount() === 0) return;
    const id = window.setTimeout(() => {
      if (activeRef.current) return;
      const next = takeNextAlert();
      if (!next) return;
      const item = { ...next.item, createdAtMs: Date.now(), queuedCount: queuedAlertCount() };
      activeRef.current = item;
      presentRef.current({ ...next, item });
    }, PROMOTE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [persistentAlert, activeRef]);

  const id = persistentAlert?.id;
  const durationMs = persistentAlert?.durationMs ?? 60_000;
  useEffect(() => {
    if (!id || !isWindowsWebView()) return;
    const timer = window.setTimeout(
      () => setPersistentAlert((prev) => (prev?.id === id ? null : prev)),
      durationMs + WINDOWS_WATCHDOG_SLACK_MS
    );
    return () => window.clearTimeout(timer);
  }, [id, durationMs, setPersistentAlert]);
}
