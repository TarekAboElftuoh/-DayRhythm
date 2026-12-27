import { collection, deleteDoc, getDocs, onSnapshot, Unsubscribe } from 'firebase/firestore';
import { db } from '../../firebase/core';
import type { ActiveAlarmItem } from './types';

/**
 * Requirement 3: Subscribe to real-time updates on active_alarms.
 * Both PC and Mobile listen via onSnapshot.
 */
export function subscribeToActiveAlarms(
  uid: string,
  onUpdate: (alarms: ActiveAlarmItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!uid) {
    return () => {};
  }

  const alarmsCol = collection(db, 'users', uid, 'active_alarms');
  return onSnapshot(
    alarmsCol,
    (snapshot) => {
      const alarms: ActiveAlarmItem[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as ActiveAlarmItem;
        alarms.push({
          ...data,
          id: docSnap.id,
        });
      });
      onUpdate(alarms);
    },
    (err) => {
      console.error('[CloudSync] Real-time active_alarms listener error:', err);
      onError?.(err);
    }
  );
}

/**
 * Periodically cleanup alarms that fired or were dismissed.
 * Dismissed alarms are purged after 30 seconds to prevent them from acting as poison pills.
 */
export async function cleanupExpiredActiveAlarms(uid: string): Promise<void> {
  if (!uid) return;
  try {
    const nowMs = Date.now();
    const ringingCutoffMs = nowMs - 5 * 60_000;
    const dismissedCutoffMs = nowMs - 30_000;
    const alarmsCol = collection(db, 'users', uid, 'active_alarms');
    const snap = await getDocs(alarmsCol);

    const toDelete: Promise<void>[] = [];
    snap.forEach((d) => {
      const data = d.data() as Partial<ActiveAlarmItem>;
      const isDismissedExpired =
        data.status === 'dismissed' && (!data.dismissedAtMs || data.dismissedAtMs < dismissedCutoffMs);
      const isRingingExpired = data.firedAtMs && data.firedAtMs < ringingCutoffMs;

      if (isDismissedExpired || isRingingExpired) {
        toDelete.push(deleteDoc(d.ref).catch(() => {}));
      }
    });

    if (toDelete.length > 0) {
      await Promise.all(toDelete);
    }
  } catch (err) {
    console.warn('[CloudSync] Cleanup expired alarms failed:', err);
  }
}
