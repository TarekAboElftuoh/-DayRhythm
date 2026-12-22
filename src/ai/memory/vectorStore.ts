/** Cache for the generic seed vectors. No user data goes in here. */
export const SHARED_VECTOR_DB = 'dr_ai_vec_shared';
const STORE = 'vectors';
const fallback = new Map<string, number[][]>();

function open(): Promise<IDBDatabase | undefined> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(undefined);
    try {
      const request = indexedDB.open(SHARED_VECTOR_DB, 1);
      request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
      request.onblocked = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function run<T>(db: IDBDatabase, mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(STORE, mode);
      const request = use(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function readVectors(key: string): Promise<number[][] | undefined> {
  const db = await open();
  if (!db) return fallback.get(key);
  const value = await run(db, 'readonly', (store) => store.get(key));
  db.close();
  return Array.isArray(value) ? (value as number[][]) : fallback.get(key);
}

export async function writeVectors(key: string, vectors: number[][]): Promise<void> {
  fallback.set(key, vectors);
  const db = await open();
  if (!db) return;
  // Only the current pack + seed set is useful, so drop older keys.
  await run(db, 'readwrite', (store) => { store.clear(); return store.put(vectors, key); });
  db.close();
}
