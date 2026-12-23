/** One voiceprint per account, on this device only. No audio is ever stored. */
import { getAiAccount } from '../memory/accountScope';
import type { VoiceprintProfile } from './voiceprint';

const DB_NAME = 'dayrhythm-voiceprint';
const STORE = 'profiles';
/** Raw clips saved by the first version of the voice sheet. */
const OLD_CLIPS_DB = 'dayrhythm-voice-calibration';

const accountKey = () => getAiAccount().uid || 'guest';

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const loadVoiceprint = () => run<VoiceprintProfile | undefined>('readonly', (store) => store.get(accountKey()));
export const saveVoiceprint = (profile: VoiceprintProfile) => run('readwrite', (store) => store.put(profile, accountKey()));

/** Removes the voiceprint and any clips left from the old version. */
export async function clearVoiceprint(): Promise<void> {
  await run('readwrite', (store) => store.delete(accountKey()));
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(OLD_CLIPS_DB);
    request.onsuccess = () => resolve();
    request.onblocked = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
