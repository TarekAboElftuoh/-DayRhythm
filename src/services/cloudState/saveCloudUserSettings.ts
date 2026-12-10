import { doc, FieldPath, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase/core';
import { toCloudPayload } from '../../utils/localOnlyPrefs';
import type { UserSettingsPayload } from './types';

export function omitUndefined<T extends object>(input: T): T {
  const output = { ...input };
  for (const key of Object.keys(output)) {
    if (Object.getOwnPropertyDescriptor(output, key)?.value === undefined) Reflect.deleteProperty(output, key);
  }
  return output;
}

/** Writes the account's canonical settings/profile document. */
export async function saveCloudUserSettings(
  uid: string,
  patch: Partial<UserSettingsPayload>
): Promise<boolean> {
  if (!uid) return false;
  try {
    const payload = {
      ...toCloudPayload(omitUndefined(patch)),
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    };
    const ref = doc(db, 'users', uid, 'settings', 'profile');
    const eventOverlap = payload.uiPrefs?.eventOverlap;
    if (eventOverlap) {
      // Merge the other settings while replacing the overlap map, including removed keys.
      const batch = writeBatch(db);
      batch.set(ref, payload, { merge: true });
      batch.set(ref, { uiPrefs: { eventOverlap } }, { mergeFields: [new FieldPath('uiPrefs', 'eventOverlap')] });
      await batch.commit();
    } else {
      await setDoc(ref, payload, { merge: true });
    }
    return true;
  } catch (error) {
    console.error('[CloudSync] Failed saving user settings to cloud:', error);
    return false;
  }
}
