import { beforeEach, describe, expect, it, vi } from 'vitest';

const setDoc = vi.fn(async () => undefined);
vi.mock('firebase/firestore', () => ({
  arrayUnion: vi.fn(), collection: vi.fn(), doc: (_db: unknown, ...p: string[]) => ({ path: p.join('/') }),
  getDocs: vi.fn(async () => ({ empty: true, docs: [], forEach: () => undefined })),
  query: vi.fn(), updateDoc: vi.fn(), where: vi.fn(), serverTimestamp: () => 'SERVER_TS',
  setDoc: (...a: unknown[]) => setDoc(...(a as [])),
}));
vi.mock('../../firebase/core', () => ({ db: {} }));

import { dismissActiveAlarmInCloud } from './alarms';

type Call = [{ path: string }, Record<string, unknown>, Record<string, unknown> | undefined];

describe('dismissActiveAlarmInCloud syncSignal write', () => {
  beforeEach(() => setDoc.mockClear());

  it('writes users/{uid}.syncSignal with mergeFields so stale extra never survives', async () => {
    await dismissActiveAlarmInCloud('u', 'all', 'dev');
    const call = (setDoc.mock.calls as unknown as Call[]).find((c) => c[0].path === 'users/u')!;
    expect(call[2]).toEqual({ mergeFields: ['syncSignal', 'updatedAt'] });
    expect((call[1].syncSignal as { extra?: unknown }).extra).toBeUndefined();
  });
});
