import { beforeEach, describe, expect, it, vi } from 'vitest';

const setDoc = vi.fn(async () => undefined);
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), deleteDoc: vi.fn(), getDoc: vi.fn(), getDocs: vi.fn(), onSnapshot: vi.fn(),
  query: vi.fn(), updateDoc: vi.fn(), where: vi.fn(), setDoc: (...a: unknown[]) => setDoc(...(a as [])),
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join('/') }),
  serverTimestamp: () => 'SERVER_TS',
}));
vi.mock('../../firebase/core', () => ({ db: {} }));
vi.mock('./alarms', () => ({ dismissActiveAlarmInCloud: vi.fn(async () => undefined) }));

import { broadcastAlertDismiss, emitCloudLiveSignal } from './liveSignals';

type Call = [{ path: string }, Record<string, unknown>, Record<string, unknown> | undefined];
const callFor = (path: string) => (setDoc.mock.calls as unknown as Call[]).find((c) => c[0].path === path)!;

describe('cloud live signals write options', () => {
  beforeEach(() => setDoc.mockClear());

  it('T3: live doc is a full replace with a top-level opId; user doc merges only syncSignal', async () => {
    await broadcastAlertDismiss('u', 'dev', 'water', 'water_confirmed', { waterOpId: 'W' });
    const live = callFor('users/u/sync/live');
    expect(live[2]).toBeUndefined();
    expect(typeof live[1].opId).toBe('string');
    expect(live[1].opId).toBeTruthy();
    expect(callFor('users/u')[2]).toEqual({ mergeFields: ['syncSignal', 'updatedAt'] });
  });

  it('emitCloudLiveSignal replaces the live doc instead of merging', async () => {
    await emitCloudLiveSignal('u', { type: 'ring' } as never);
    expect(callFor('users/u/sync/live')[2]).toBeUndefined();
  });
});
