import { beforeEach, describe, expect, it, vi } from 'vitest';

const setDoc = vi.fn(async () => undefined);
vi.mock('firebase/firestore', () => ({
  setDoc: (...a: unknown[]) => setDoc(...(a as [])),
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join('/') }),
  serverTimestamp: () => 'SERVER_TS',
}));
vi.mock('../../firebase/core', () => ({ db: {} }));

import { broadcastAlertTrigger, setCloudAlertSession } from './alertSessions';

type Call = [{ path: string }, Record<string, unknown>, Record<string, unknown> | undefined];
const callFor = (path: string) => (setDoc.mock.calls as unknown as Call[]).find((c) => c[0].path === path)!;
const USER_OPTS = { mergeFields: ['syncSignal', 'updatedAt'] };

describe('alert session cloud writes', () => {
  beforeEach(() => { setDoc.mockClear(); vi.useRealTimers(); });

  it('trigger: top-level opId, full-replace live doc, mergeFields user doc', async () => {
    await broadcastAlertTrigger('u', 'dev', { alertId: 'a1', title: 'T' });
    const live = callFor('users/u/sync/live');
    const user = callFor('users/u');
    expect(live[2]).toBeUndefined();
    expect(String(live[1].opId)).toMatch(/^trig_/);
    expect((user[1].syncSignal as { opId: string }).opId).toBe(live[1].opId);
    expect(user[2]).toEqual(USER_OPTS);
  });

  it('same alertId ringing twice gets two different opIds', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    await broadcastAlertTrigger('u', 'dev', { alertId: 'a1', title: 'T' });
    vi.setSystemTime(2000);
    await broadcastAlertTrigger('u', 'dev', { alertId: 'a1', title: 'T' });
    const ids = (setDoc.mock.calls as unknown as Call[]).filter((c) => c[0].path === 'users/u/sync/live').map((c) => c[1].opId);
    expect(new Set(ids).size).toBe(2);
  });

  it('dismissed: unique opId, full replace, user doc mergeFields with same opId', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    await setCloudAlertSession('u', { status: 'dismissed', alertId: 'a', dismissedBy: 'dev' });
    vi.setSystemTime(2000);
    await setCloudAlertSession('u', { status: 'dismissed', alertId: 'b', dismissedBy: 'dev' });
    const calls = setDoc.mock.calls as unknown as Call[];
    const lives = calls.filter((c) => c[0].path === 'users/u/sync/live');
    const users = calls.filter((c) => c[0].path === 'users/u');
    expect(lives).toHaveLength(2);
    expect(lives[0][1].opId).toBeTruthy();
    expect(lives[0][1].opId).not.toBe(lives[1][1].opId);
    lives.forEach((l) => expect(l[2]).toBeUndefined());
    users.forEach((u, i) => {
      expect(u[2]).toEqual(USER_OPTS);
      expect((u[1].syncSignal as { opId: string }).opId).toBe(lives[i][1].opId);
    });
  });
});
