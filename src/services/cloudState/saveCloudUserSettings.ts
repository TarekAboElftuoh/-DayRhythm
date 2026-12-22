import { doc, FieldPath, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase/core';
import { toCloudPayload } from '../../utils/localOnlyPrefs';
import type { UserSettingsPayload } from './types';
import { isMongoProvider, mongoTimestamp, mongoWriteProfile } from '../../firebase/mongoBridge';

export const CLOUD_WRITE_TIMEOUT_MS = 10_000;

export function omitUndefined<T extends object>(input: T): T {
  const output = { ...input };
  for (const key of Object.keys(output)) {
    if (Object.getOwnPropertyDescriptor(output, key)?.value === undefined) Reflect.deleteProperty(output, key);
  }
  return output;
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function awaitBoundedWrite(writePromise: Promise<unknown>, timeoutMs: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => {
      console.warn('[CloudSync] Timed out saving user settings to cloud');
      finish(false);
    }, Math.max(1, timeoutMs));
    writePromise.then(
      () => finish(true),
      (error) => {
        if (!settled) console.error('[CloudSync] Failed saving user settings to cloud:', error);
        finish(false);
      }
    );
  });
}

/** Writes the account's canonical settings/profile document. */
export async function saveCloudUserSettings(
  uid: string,
  patch: Partial<UserSettingsPayload>,
  timeoutMs = CLOUD_WRITE_TIMEOUT_MS
): Promise<boolean> {
  if (!uid || isBrowserOffline()) return false;
  try {
    if (isMongoProvider()) {
      const now = Date.now();
      const data = { ...toCloudPayload(omitUndefined(patch)), updatedAtMs: now, updatedAt: mongoTimestamp(now) };
      // Same as Firestore below: the overlap map is replaced so removed keys stay removed.
      const replaced = data.uiPrefs?.eventOverlap ? [['uiPrefs', 'eventOverlap']] : [];
      return await awaitBoundedWrite(mongoWriteProfile(uid, data, replaced), timeoutMs);
    }
    const payload = {
      ...toCloudPayload(omitUndefined(patch)),
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    };
    const ref = doc(db, 'users', uid, 'settings', 'profile');
    const eventOverlap = payload.uiPrefs?.eventOverlap;
    const writePromise = eventOverlap
      ? (() => {
          // Merge the other settings while replacing the overlap map, including removed keys.
          const batch = writeBatch(db);
          batch.set(ref, payload, { merge: true });
          batch.set(ref, { uiPrefs: { eventOverlap } }, { mergeFields: [new FieldPath('uiPrefs', 'eventOverlap')] });
          return batch.commit();
        })()
      : setDoc(ref, payload, { merge: true });
    return await awaitBoundedWrite(writePromise, timeoutMs);
  } catch (error) {
    console.error('[CloudSync] Failed saving user settings to cloud:', error);
    return false;
  }
}
