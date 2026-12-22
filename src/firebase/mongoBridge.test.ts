import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./core', () => ({
  db: {},
  auth: { currentUser: { uid: 'a', getIdToken: async () => 't' } },
}));

import { isMongoProvider, mongoReadUser, mongoTimestamp, toPlain } from './mongoBridge';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('mongoBridge', () => {
  it('stays on Firestore unless the flag is exactly mongo', () => {
    expect(isMongoProvider()).toBe(false);
    vi.stubEnv('VITE_DB_PROVIDER', 'mongo');
    expect(isMongoProvider()).toBe(true);
  });

  it('throws on a failed read instead of reporting an empty account', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":false}', { status: 503 })));
    await expect(mongoReadUser('a')).rejects.toThrow('503');
  });

  it('refuses another user', async () => {
    await expect(mongoReadUser('b')).rejects.toThrow('signed-in user');
  });

  it('stamps writes in the Timestamp shape', () => {
    expect(mongoTimestamp(1_234)).toEqual({ seconds: 1, nanoseconds: 234_000_000 });
  });

  it('flattens Firestore timestamps', () => {
    const stamp = { seconds: 5, nanoseconds: 6, toMillis: () => 5000 };
    expect(toPlain({ a: [stamp] })).toEqual({ a: [{ seconds: 5, nanoseconds: 6 }] });
  });
});
