// Temporary MongoDB REST routes. Everything except /health needs the caller's own Firebase ID token.
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import {
  MONGO_DB_NAME,
  MONGO_SUBCOLLECTIONS,
  listDocs,
  pingMongo,
  readDoc,
  toRecord,
  updateDocSerial,
  upsertDocs,
  type MongoData,
  type MongoSubcollection,
} from './mongoAdapter';
import { requireFirebaseAuth, type VerifiedFirebaseToken } from './security';

const BODY_LIMIT = '10mb';
const ID_PATTERN = /^[^/]{1,256}$/;
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isMap(value: unknown): value is MongoData {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Firestore `merge: true` semantics: non-empty maps merge deeply, everything else (incl. `{}`) replaces. */
export function mergeData(current: MongoData, patch: MongoData): MongoData {
  const out: MongoData = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (BLOCKED_KEYS.has(key)) continue;
    const previous = out[key];
    out[key] = isMap(value) && Object.keys(value).length > 0 && isMap(previous) ? mergeData(previous, value) : value;
  }
  return out;
}

export function deletePath(data: MongoData, path: string[]): MongoData {
  const [head, ...rest] = path;
  if (head === undefined || BLOCKED_KEYS.has(head) || !Object.hasOwn(data, head)) return data;
  const out: MongoData = { ...data };
  const child = out[head];
  if (rest.length === 0) delete out[head];
  else if (isMap(child)) out[head] = deletePath(child, rest);
  return out;
}

function isPathList(value: unknown): value is string[][] {
  return Array.isArray(value) && value.every((p) => Array.isArray(p) && p.every((s) => typeof s === 'string'));
}

function ownsUid(res: Response, uid: unknown): uid is string {
  const user = res.locals.firebaseUser as VerifiedFirebaseToken | undefined;
  return typeof uid === 'string' && user?.uid === uid;
}

type Handler = (req: Request, res: Response) => Promise<void>;

/** Driver errors can carry host names, so only the error name/code is ever logged. */
function guarded(handler: Handler) {
  return async (req: Request, res: Response) => {
    try {
      await handler(req, res);
    } catch (err) {
      const { name, code } = err as { name?: string; code?: unknown };
      console.error('[mongo] request failed:', name, code ?? '');
      res.status(503).json({ ok: false, error: 'MongoDB unavailable' });
    }
  };
}

function requireOwnUid(req: Request, res: Response, next: NextFunction): void {
  if (ownsUid(res, req.params.uid)) next();
  else res.status(403).json({ error: 'Forbidden' });
}

function subcollectionOf(req: Request): MongoSubcollection | null {
  return MONGO_SUBCOLLECTIONS.find((name) => name === req.params.sub) ?? null;
}

function writeHandler(isRoot: boolean): Handler {
  return async (req, res) => {
    const name = isRoot ? 'users' : subcollectionOf(req);
    const docId = isRoot ? null : String(req.params.docId);
    const body = (req.body ?? {}) as { data?: unknown; deletePaths?: unknown; mustExist?: unknown };
    const { data, deletePaths = [] } = body;
    if (!name || (docId !== null && !ID_PATTERN.test(docId))) {
      res.status(404).json({ error: 'Unknown collection or document' });
      return;
    }
    if (!isMap(data) || !isPathList(deletePaths)) {
      res.status(400).json({ error: 'Invalid body' });
      return;
    }
    // A delete-only patch mirrors `updateDoc`, so it must not create the document.
    const mustExist = body.mustExist === true || (deletePaths.length > 0 && Object.keys(data).length === 0);
    await updateDocSerial(
      name,
      String(req.params.uid),
      docId,
      (current) => mergeData(deletePaths.reduce(deletePath, current), data),
      mustExist,
    );
    res.json({ ok: true });
  };
}

const migrate: Handler = async (req, res) => {
  const { uid, rootDoc, subcollections } = (req.body ?? {}) as Record<string, unknown>;
  if (!ownsUid(res, uid)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const groups = isMap(subcollections) ? subcollections : null;
  const valid =
    (rootDoc === null || isMap(rootDoc)) &&
    groups !== null &&
    MONGO_SUBCOLLECTIONS.every((name) => {
      const rows = groups[name] ?? [];
      return Array.isArray(rows) && rows.every((r) => isMap(r) && typeof r.id === 'string' && ID_PATTERN.test(r.id) && isMap(r.data));
    });
  if (!valid) {
    res.status(400).json({ error: 'Invalid body' });
    return;
  }
  const counts: Record<string, number> = {
    users: await upsertDocs('users', isMap(rootDoc) ? [toRecord(uid, null, rootDoc)] : []),
  };
  for (const name of MONGO_SUBCOLLECTIONS) {
    const rows = (groups[name] ?? []) as Array<{ id: string; data: MongoData }>;
    counts[name] = await upsertDocs(name, rows.map((r) => toRecord(uid, r.id, r.data)));
  }
  res.json({ ok: true, counts });
};

/** Mount before the global JSON parser: these routes parse larger bodies, after auth. */
export function createMongoRouter(): Router {
  const router = express.Router();
  const json = express.json({ limit: BODY_LIMIT });
  const own = [requireFirebaseAuth, requireOwnUid];

  router.get('/health', guarded(async (_req, res) => {
    await pingMongo();
    res.json({ ok: true, db: MONGO_DB_NAME });
  }));
  router.post('/migrate', requireFirebaseAuth, json, guarded(migrate));

  router.get('/user/:uid', own, guarded(async (req, res) => {
    res.json({ ok: true, data: await readDoc('users', String(req.params.uid), null) });
  }));
  router.put('/user/:uid', own, json, guarded(writeHandler(true)));

  router.get('/user/:uid/:sub', own, guarded(async (req, res) => {
    const name = subcollectionOf(req);
    if (!name) res.status(404).json({ error: 'Unknown collection' });
    else res.json({ ok: true, docs: await listDocs(name, String(req.params.uid)) });
  }));
  router.get('/user/:uid/:sub/:docId', own, guarded(async (req, res) => {
    const name = subcollectionOf(req);
    if (!name) res.status(404).json({ error: 'Unknown collection' });
    else res.json({ ok: true, data: await readDoc(name, String(req.params.uid), String(req.params.docId)) });
  }));
  router.put('/user/:uid/:sub/:docId', own, json, guarded(writeHandler(false)));

  return router;
}
