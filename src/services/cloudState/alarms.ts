import {
  arrayUnion,
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../../firebase/core';
import type { TaskSoundCategory } from '../../types/dayrhythm';
import type { ActiveAlarmItem } from './types';
import { withoutUndefined } from './withoutUndefined';

export async function registerActiveAlarm(
  uid: string,
  alarm: {
    id: string;
    title: string;
    body?: string;
    category?: TaskSoundCategory;
    originClientId: string;
    medicationId?: string;
    doseTime24?: string;
    taskId?: string;
    taskListId?: string;
  }
): Promise<boolean> {
  if (!uid || !alarm.id) return false;
  try {
    const nowMs = Date.now();
    const alarmDoc: ActiveAlarmItem = {
      id: alarm.id,
      uid,
      title: alarm.title,
      body: alarm.body || '',
      category: alarm.category || 'general',
      status: 'ringing',
      originClientId: alarm.originClientId,
      firedAtMs: nowMs,
      medicationId: alarm.medicationId,
      doseTime24: alarm.doseTime24,
      taskId: alarm.taskId,
      taskListId: alarm.taskListId,
    };

    const alarmRef = doc(db, 'users', uid, 'active_alarms', alarm.id);
    await setDoc(
      alarmRef,
      {
        ...withoutUndefined(alarmDoc),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    return true;
  } catch (error) {
    console.error('[CloudSync] Failed registering active alarm:', error);
    return false;
  }
}

export interface DismissScope {
  /** Only this medication's alarms (and only this dose, when given). */
  medicationId?: string;
  doseTime24?: string;
  /** Everything except medication alarms: another kind of "تم" must never stop a dose. */
  skipMedications?: boolean;
}

export function isInDismissScope(alarm: { medicationId?: string; doseTime24?: string }, scope?: DismissScope): boolean {
  if (scope?.medicationId) {
    return alarm.medicationId === scope.medicationId &&
      (!scope.doseTime24 || !alarm.doseTime24 || alarm.doseTime24 === scope.doseTime24);
  }
  return !(scope?.skipMedications && alarm.medicationId);
}

/**
 * Requirement 3: Update alarm status to "dismissed" in the active_alarms collection.
 * When called on either device, the other device's onSnapshot triggers and stops sound/notification immediately.
 */
export async function dismissActiveAlarmInCloud(
  uid: string,
  alarmId: string,
  clientId: string,
  scope?: DismissScope
): Promise<boolean> {
  if (!uid) return false;
  try {
    const nowMs = Date.now();

    // A medication id is not an alarm doc id: its docs are matched below.
    if (alarmId && alarmId !== 'all' && !scope?.medicationId) {
      const alarmRef = doc(db, 'users', uid, 'active_alarms', alarmId);
      await setDoc(
        alarmRef,
        {
          status: 'dismissed',
          dismissedByClientId: clientId,
          dismissedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }

    // Also mark the ringing alarms in scope (all of them by default) as dismissed
    const alarmsCol = collection(db, 'users', uid, 'active_alarms');
    const ringingQuery = query(alarmsCol, where('status', '==', 'ringing'));
    const snap = await getDocs(ringingQuery);

    if (!snap.empty) {
      await Promise.all(
        snap.docs.filter((d) => isInDismissScope(d.data() as Partial<ActiveAlarmItem>, scope)).map((d) =>
          updateDoc(d.ref, {
            status: 'dismissed',
            dismissedByClientId: clientId,
            dismissedAtMs: nowMs,
            updatedAt: serverTimestamp(),
          }).catch((err) => {
            console.warn('[CloudSync] Failed updating alarm doc:', d.id, err);
          })
        )
      );
    }

    // Also notify Android background service via users/{uid}.syncSignal for seamless cross-device silence
    const userDocRef = doc(db, 'users', uid);
    await setDoc(
      userDocRef,
      {
        syncSignal: {
          scope: 'alarm_dismiss',
          action: 'dismiss',
          clientId,
          timestampMs: nowMs,
          opId: `dismiss_${nowMs}_${clientId}`,
          ...(scope?.medicationId
            ? { extra: { alertId: scope.medicationId, medicationId: scope.medicationId, doseTime24: scope.doseTime24 ?? '' } }
            : {}),
        },
        updatedAt: serverTimestamp(),
      },
      { mergeFields: ['syncSignal', 'updatedAt'] }
    ).catch((e) => console.warn('[CloudSync] Failed writing syncSignal:', e));

    return true;
  } catch (error) {
    console.error('[CloudSync] Failed dismissing active alarm in cloud:', error);
    return false;
  }
}

export async function saveDismissedKeyToCloud(
  uid: string,
  occurrenceKey: string
): Promise<boolean> {
  if (!uid || !occurrenceKey) return false;
  try {
    const userDocRef = doc(db, 'users', uid);
    await setDoc(
      userDocRef,
      {
        dismissedKeys: arrayUnion(occurrenceKey),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return true;
  } catch (error) {
    console.warn('[CloudSync] Failed saving dismissedKey:', error);
    return false;
  }
}

export { subscribeToActiveAlarms, cleanupExpiredActiveAlarms } from './activeAlarmsWatch';
