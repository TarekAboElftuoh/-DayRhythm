import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, Record<string, unknown>>();

// The adapter is mocked so tests never reach Atlas, even when CI provides MONGO_URI.
vi.mock('./mongoAdapter', async (importOriginal) => ({
  ...await importOriginal<typeof import('./mongoAdapter')>(),
  pingMongo: vi.fn(async () => {}),
  readDoc: vi.fn(async (name: string, uid: string, docId: string | null) => store.get(`${name}:${uid}:${docId}`) ?? null),
  listDocs: vi.fn(async () => []),
  toRecord: (uid: string, docId: string | null, data: unknown) => ({ uid, docId, data }),
  upsertDocs: vi.fn(async (_name: string, records: unknown[]) => records.length),
  updateDocSerial: vi.fn(async (name: string, uid: string, docId: string | null, change: (c: object) => Record<string, unknown>, mustExist?: boolean) => {
    const key = `${name}:${uid}:${docId}`;
    if (mustExist && !store.has(key)) return 0;
    store.set(key, change(store.get(key) ?? {}));
    return 1;
  }),
}));

vi.mock('./security', () => ({
  requireFirebaseAuth: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const uid = req.headers.authorization?.replace('Bearer ', '');
    if (!uid) return void res.status(401).json({ error: 'auth' });
    res.locals.firebaseUser = { uid };
    next();
  },
}));

let server: Server;
let base = '';

beforeAll(async () => {
  const { createMongoRouter } = await import('./mongoRoutes');
  const app = express();
  app.use('/api/mongo', createMongoRouter());
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/mongo`;
});
afterAll(() => void server.close());
beforeEach(() => store.clear());

const call = (path: string, uid?: string, method = 'GET', body?: unknown) =>
  fetch(`${base}${path}`, {
    method,
    headers: { ...(uid ? { Authorization: `Bearer ${uid}` } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('mongo routes', () => {
  it('reports health without auth', async () => {
    expect(await (await call('/health')).json()).toEqual({ ok: true, db: 'TA13-DayRhythm' });
  });

  it('requires a token and only serves the token owner', async () => {
    expect((await call('/user/a')).status).toBe(401);
    expect((await call('/user/a', 'b')).status).toBe(403);
    expect((await call('/user/a/settings/profile', 'b', 'PUT', { data: {} })).status).toBe(403);
    expect((await call('/migrate', 'b', 'POST', { uid: 'a', rootDoc: {}, subcollections: {} })).status).toBe(403);
  });

  it('rejects unknown collections', async () => {
    expect((await call('/user/a/secrets', 'a')).status).toBe(404);
    expect((await call('/user/a/secrets/x', 'a', 'PUT', { data: {} })).status).toBe(404);
  });

  it('merges like Firestore and applies deletePaths first', async () => {
    const path = '/user/a/settings/profile';
    await call(path, 'a', 'PUT', { data: { uiPrefs: { x: 1, map: { old: 1 } }, list: [1, 2] } });
    await call(path, 'a', 'PUT', { data: { uiPrefs: { map: { new: 2 } }, list: [3] }, deletePaths: [['uiPrefs', 'map']] });
    expect((await (await call(path, 'a')).json()).data).toEqual({ uiPrefs: { x: 1, map: { new: 2 } }, list: [3] });
  });

  it('clears a map written as {}', async () => {
    await call('/user/a', 'a', 'PUT', { data: { m: { old: 1 } } });
    await call('/user/a', 'a', 'PUT', { data: { m: {} } });
    expect((await (await call('/user/a', 'a')).json()).data).toEqual({ m: {} });
  });

  it('never creates a document from an update-only write', async () => {
    await call('/user/a', 'a', 'PUT', { data: { phoneBattery: {} }, mustExist: true });
    await call('/user/a/settings/profile', 'a', 'PUT', { data: {}, deletePaths: [['completedOverrides', 'x']] });
    expect(store.size).toBe(0);
  });

  it('migrates the root doc and tolerates empty subcollections', async () => {
    const res = await call('/migrate', 'a', 'POST', {
      uid: 'a',
      rootDoc: { n: 1 },
      subcollections: { settings: [{ id: 'profile', data: { n: 2 } }], memories: [] },
    });
    expect((await res.json()).counts).toMatchObject({ users: 1, settings: 1, memories: 0, medications: 0 });
  });

  it.each(['ai_memory', 'dayTasks', 'dayTaskMeta', 'sync'])('migrates and serves %s', async (name) => {
    const { upsertDocs } = await import('./mongoAdapter');
    const doc = { id: 'sample', data: { n: 1 } };
    const migrated = await call('/migrate', 'a', 'POST', {
      uid: 'a',
      rootDoc: null,
      subcollections: { [name]: [doc] },
    });
    expect(migrated.status).toBe(200);
    expect((await migrated.json()).counts[name]).toBe(1);
    expect(upsertDocs).toHaveBeenCalledWith(name, [{ uid: 'a', docId: doc.id, data: doc.data }]);

    const path = `/user/a/${name}`;
    expect(await (await call(path, 'a')).json()).toEqual({ ok: true, docs: [] });
    expect((await call(`${path}/sample`, 'a', 'PUT', { data: doc.data })).status).toBe(200);
    expect(await (await call(`${path}/sample`, 'a')).json()).toEqual({ ok: true, data: doc.data });
  });
});
