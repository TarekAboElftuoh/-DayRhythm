/**
 * Temporary MongoDB switch (VITE_DB_PROVIDER=mongo; Firestore stays the default) plus a one-shot
 * Firestore -> MongoDB copy, run from DevTools: `await window.__dayRhythmCopyToMongo()`.
 */
import { collection, doc, getDocFromServer, getDocsFromServer } from 'firebase/firestore';
import { auth, db } from './core';

const SUBCOLLECTIONS = [
  'settings',
  'active_alarms',
  'medications',
  'creativeActivities',
  'memories',
  'ai_memory',
  'dayTasks',
  'dayTaskMeta',
  'sync',
] as const;
const POLL_MS = 15_000;

export type MongoData = Record<string, unknown>;

export function isMongoProvider(): boolean {
  return import.meta.env.VITE_DB_PROVIDER === 'mongo';
}

async function mongoFetch<T>(uid: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new Error('MongoDB access requires the signed-in user');
  const res = await fetch(`/api/mongo${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await user.getIdToken()}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json()) as T & { ok?: boolean };
  // A failed read must never look like an empty account.
  if (!res.ok || json.ok !== true) throw new Error(`MongoDB request failed (${res.status})`);
  return json;
}

const userPath = (uid: string) => `/user/${encodeURIComponent(uid)}`;
const profilePath = (uid: string) => `${userPath(uid)}/settings/profile`;

/** users/{uid} and users/{uid}/settings/profile; null when the document does not exist. */
export async function mongoReadUser(uid: string): Promise<{ user: MongoData | null; profile: MongoData | null }> {
  const [user, profile] = await Promise.all([
    mongoFetch<{ data: MongoData | null }>(uid, userPath(uid)),
    mongoFetch<{ data: MongoData | null }>(uid, profilePath(uid)),
  ]);
  return { user: user.data, profile: profile.data };
}

export async function mongoWriteProfile(uid: string, data: MongoData, deletePaths: string[][] = []): Promise<void> {
  await mongoFetch(uid, profilePath(uid), 'PUT', { data, deletePaths });
}

export async function mongoWriteUser(
  uid: string,
  data: MongoData,
  options: { deletePaths?: string[][]; mustExist?: boolean } = {},
): Promise<void> {
  await mongoFetch(uid, userPath(uid), 'PUT', { data, ...options });
}

/** JSON stand-in for `serverTimestamp()`, shaped like a migrated Firestore Timestamp. */
export function mongoTimestamp(ms = Date.now()): { seconds: number; nanoseconds: number } {
  return { seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1_000_000 };
}

/** Stand-in for onSnapshot: polls and reports only changes. */
export function mongoWatchUser(
  uid: string,
  onChange: (user: MongoData | null, profile: MongoData | null) => void,
  onError?: (err: Error) => void,
): () => void {
  let disposed = false;
  let last = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poll = async () => {
    try {
      const { user, profile } = await mongoReadUser(uid);
      const next = JSON.stringify([user, profile]);
      if (!disposed && next !== last) {
        last = next;
        onChange(user, profile);
      }
    } catch (err) {
      if (!disposed) onError?.(err as Error);
    }
    if (!disposed) timer = setTimeout(() => void poll(), POLL_MS);
  };
  void poll();
  return () => {
    disposed = true;
    clearTimeout(timer);
  };
}

/** Firestore Timestamps become plain `{ seconds, nanoseconds }`, which the app already accepts. */
export function toPlain(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toPlain);
  if (typeof value !== 'object' || value === null) return value;
  const stamp = value as { seconds?: unknown; nanoseconds?: unknown; toMillis?: unknown };
  if (typeof stamp.toMillis === 'function') return { seconds: stamp.seconds, nanoseconds: stamp.nanoseconds };
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toPlain(item)]));
}

/** Reads from the Firestore server (never the partial offline cache) and upserts into MongoDB. */
export async function copyCurrentUserFirestoreToMongo(uid: string): Promise<Record<string, number>> {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Sign in before copying to MongoDB');
  const root = await getDocFromServer(doc(db, 'users', uid));
  const subcollections: Record<string, Array<{ id: string; data: unknown }>> = {};
  for (const name of SUBCOLLECTIONS) {
    const snap = await getDocsFromServer(collection(db, 'users', uid, name));
    subcollections[name] = snap.docs.map((d) => ({ id: d.id, data: toPlain(d.data()) }));
  }
  const result = await mongoFetch<{ counts: Record<string, number> }>(uid, '/migrate', 'POST', {
    uid,
    rootDoc: root.exists() ? toPlain(root.data()) : null,
    subcollections,
  });
  return result.counts;
}

declare global {
  interface Window {
    __dayRhythmCopyToMongo?: () => Promise<Record<string, number>>;
  }
}

// Dev server or flagged build only; production Firestore builds never expose it.
if (typeof window !== 'undefined' && (import.meta.env.DEV || isMongoProvider())) {
  window.__dayRhythmCopyToMongo = () => copyCurrentUserFirestoreToMongo(auth.currentUser?.uid ?? '');
}
