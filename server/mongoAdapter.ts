// Temporary MongoDB Atlas adapter. Reads MONGO_URI from the environment only; never log it.
import { MongoClient, type Collection, type Db } from 'mongodb';

export const MONGO_DB_NAME = 'TA13-DayRhythm';
export const MONGO_SUBCOLLECTIONS = [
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
export type MongoSubcollection = (typeof MONGO_SUBCOLLECTIONS)[number];

export type MongoData = Record<string, unknown>;
export interface MongoRecord {
  _id: string;
  uid: string;
  docId?: string;
  data: MongoData;
}

let connecting: Promise<MongoClient> | null = null;

export async function getMongoDb(): Promise<Db> {
  const uri = process.env.MONGO_URI;
  if (!uri) throw Object.assign(new Error('MONGO_URI is not configured.'), { name: 'MongoNotConfigured' });
  connecting ??= new MongoClient(uri, { serverSelectionTimeoutMS: 8_000 }).connect().catch((err: unknown) => {
    connecting = null;
    throw err;
  });
  return (await connecting).db(MONGO_DB_NAME);
}

export async function pingMongo(): Promise<void> {
  await (await getMongoDb()).command({ ping: 1 });
}

/** `docId` null addresses the root `users/{uid}` document. */
function keyOf(uid: string, docId: string | null): string {
  return docId === null ? uid : `${uid}/${docId}`;
}

async function collectionFor(name: MongoSubcollection | 'users'): Promise<Collection<MongoRecord>> {
  return (await getMongoDb()).collection<MongoRecord>(name);
}

export function toRecord(uid: string, docId: string | null, data: MongoData): MongoRecord {
  return { _id: keyOf(uid, docId), uid, ...(docId === null ? {} : { docId }), data };
}

export async function readDoc(name: MongoSubcollection | 'users', uid: string, docId: string | null): Promise<MongoData | null> {
  const found = await (await collectionFor(name)).findOne({ _id: keyOf(uid, docId) });
  return found?.data ?? null;
}

export async function listDocs(name: MongoSubcollection, uid: string): Promise<Array<{ id: string; data: MongoData }>> {
  const rows = await (await collectionFor(name)).find({ uid }).toArray();
  return rows.map((row) => ({ id: row.docId ?? '', data: row.data }));
}

export async function upsertDocs(name: MongoSubcollection | 'users', records: MongoRecord[]): Promise<number> {
  if (records.length === 0) return 0;
  await (await collectionFor(name)).bulkWrite(
    records.map((record) => ({ replaceOne: { filter: { _id: record._id }, replacement: record, upsert: true } })),
  );
  return records.length;
}

const writeChains = new Map<string, Promise<unknown>>();

/** Read-modify-replace, serialized per document so parallel patches don't drop each other. */
export function updateDocSerial(
  name: MongoSubcollection | 'users',
  uid: string,
  docId: string | null,
  change: (current: MongoData) => MongoData,
  mustExist = false,
): Promise<number> {
  const chainKey = `${name}:${keyOf(uid, docId)}`;
  const run = async () => {
    const current = await readDoc(name, uid, docId);
    // Firestore `updateDoc` never creates a document.
    if (current === null && mustExist) return 0;
    return upsertDocs(name, [toRecord(uid, docId, change(current ?? {}))]);
  };
  const next = (writeChains.get(chainKey) ?? Promise.resolve()).then(run, run);
  writeChains.set(chainKey, next);
  const cleanup = () => {
    if (writeChains.get(chainKey) === next) writeChains.delete(chainKey);
  };
  void next.then(cleanup, cleanup);
  return next;
}
