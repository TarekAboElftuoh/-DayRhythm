import { deleteField, doc, FieldPath, runTransaction, serverTimestamp, setDoc, writeBatch, type SetOptions } from 'firebase/firestore';
import { db } from '../../firebase/core';
import { hasSharedFields, rebaseOnCloud } from '../../app/settingsRebase';
import { toCloudPayload } from '../../utils/localOnlyPrefs';
import { reportProfilePayloadSize } from './profileSizeTelemetry';
import type { UserSettingsPayload } from './types';

export const CLOUD_WRITE_TIMEOUT_MS = 10_000;

export function omitUndefined<T extends object>(input: T): T {
  const output = { ...input };
  for (const key of Object.keys(output)) {
    if (Object.getOwnPropertyDescriptor(output, key)?.value === undefined) Reflect.deleteProperty(output, key);
  }
  return output;
}

/** Firestore rejects `undefined` at any depth, and one bad field would hold back every setting queued with it. */
function withoutUndefined(value: unknown): unknown {
  if (Array.isArray(value)) return value.filter((v) => v !== undefined).map(withoutUndefined);
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).flatMap(([k, v]) => (v === undefined ? [] : [[k, withoutUndefined(v)]])));
}

/** The write merges maps, so a trip without a return date must remove the last trip's, or it would end this one. */
function clearOldReturnDate<T extends Partial<UserSettingsPayload>>(payload: T): T {
  if (!payload.travelState || payload.travelState.returnDate) return payload;
  return { ...payload, travelState: { ...payload.travelState, returnDate: deleteField() } };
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
    const clean = withoutUndefined(toCloudPayload(patch)) as Partial<UserSettingsPayload>;
    const fields = { ...clean, updatedAtMs: Date.now() };
    reportProfilePayloadSize(fields);
    const payload = {
      ...clearOldReturnDate(fields),
      updatedAt: serverTimestamp(),
    };
    const ref = doc(db, 'users', uid, 'settings', 'profile');
    const eventOverlap = payload.uiPrefs?.eventOverlap;
    // Merge the other settings while replacing the overlap map, including removed keys.
    const putAll = (writer: { set(target: typeof ref, data: object, options: SetOptions): unknown }, data: object) => {
      writer.set(ref, data, { merge: true });
      if (eventOverlap) {
        writer.set(ref, { uiPrefs: { eventOverlap } }, { mergeFields: [new FieldPath('uiPrefs', 'eventOverlap')] });
      }
    };
    const write = async (): Promise<void> => {
      if (hasSharedFields(payload)) {
        // Read and write as one step. It fails while unreachable, so the SDK never holds an old copy to send later.
        await runTransaction(db, async (transaction) => {
          const cloud = await transaction.get(ref);
          putAll(transaction, rebaseOnCloud(uid, payload, cloud.data() ?? {}));
        });
      } else if (eventOverlap) {
        const batch = writeBatch(db);
        putAll(batch, payload);
        await batch.commit();
      } else await setDoc(ref, payload, { merge: true });
    };
    return await awaitBoundedWrite(write(), timeoutMs);
  } catch (error) {
    console.error('[CloudSync] Failed saving user settings to cloud:', error);
    return false;
  }
}
