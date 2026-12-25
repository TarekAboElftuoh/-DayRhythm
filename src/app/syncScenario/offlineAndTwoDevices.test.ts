// @vitest-environment happy-dom
/** Audit 3.3: the app's real sync hooks, rendered by React, through an offline launch and a second device. */
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => import('./fakeFirestore'));
vi.mock('../../firebase/core', async () => (await import('./fakeAccount')).firebaseCore);
vi.mock('../../services/googleCalendarAuth', async (original) =>
  ({ ...await original<object>(), ...(await import('./fakeAccount')).calendarAuth }));
vi.mock('../../services/googleDriveStorage', async (original) =>
  ({ ...await original<object>(), ...(await import('./fakeAccount')).driveStorage }));

import { cloud } from './fakeFirestore';
import {
  advance, endScenario, goOffline, goOnline, launchApp, memory, names, profilePath, returnToForeground, rules,
  signIn, START, startScenario,
} from './launchApp';

beforeEach(startScenario);
afterEach(endScenario);

const saved = (at: number, over: object = {}) => ({
  memories: [memory('m1', 'cloud rule')], creativeActivities: [{ id: 'c1', name: 'Cloud activity' }], updatedAtMs: at, ...over,
});
const addBoth = async (app: ReturnType<typeof launchApp>) => {
  await app.do((a) => a.handleAddMemory({ category: 'general', ruleText: 'offline rule' }));
  await app.do((a) => a.handleAddCreativeActivity({ name: 'Offline activity', weeklyGoalSessions: 2, sessionMinutes: 30 }));
};

describe('offline launch with a cached account', () => {
  async function launchOffline(uid: string) {
    const path = profilePath(uid);
    cloud.remoteWrite(path, saved(START - 60_000));
    cloud.seedCache(path, saved(START - 60_000));
    cloud.seedCache(`users/${uid}`, {});
    await goOffline();
    const app = launchApp();
    await signIn(uid);
    expect(rules(app.now.memories)).toEqual(['cloud rule']);
    expect(names(app.now.creativeActivities)).toEqual(['Cloud activity']);
    return { app, path };
  }
  const bothRules = ['cloud rule', 'offline rule'];
  const bothNames = ['Cloud activity', 'Offline activity'];

  it('keeps a new memory and activity through retries, foreground and reconnect', async () => {
    const { app, path } = await launchOffline('offline-1');
    await addBoth(app);
    const readsBefore = cloud.reads.filter((p) => p === path).length;
    await advance(15_000);
    const readsAfterRetry = cloud.reads.filter((p) => p === path).length;
    expect(readsAfterRetry).toBeGreaterThan(readsBefore);
    await returnToForeground();
    expect(cloud.reads.filter((p) => p === path).length).toBeGreaterThan(readsAfterRetry);
    expect(app.now.account.current?.ready).toBe(false);
    expect(rules(app.now.memories)).toEqual(bothRules);
    expect(names(app.now.creativeActivities)).toEqual(bothNames);

    await goOnline();
    await advance(5_000);
    expect(app.now.account.current?.ready).toBe(true);
    expect(rules(app.now.memories)).toEqual(bothRules);
    expect(names(app.now.creativeActivities)).toEqual(bothNames);
    expect(rules(cloud.get(path).memories)).toEqual(bothRules);
    expect(names(cloud.get(path).creativeActivities)).toEqual(bothNames);
  });

  it('keeps them when the app is closed offline and opened again', async () => {
    const { app, path } = await launchOffline('offline-2');
    await addBoth(app);
    app.close();
    const reopened = launchApp();
    await signIn('offline-2');
    await advance(5_000);
    expect(rules(reopened.now.memories)).toEqual(bothRules);
    await goOnline();
    await advance(5_000);
    expect(rules(cloud.get(path).memories)).toEqual(bothRules);
    expect(names(cloud.get(path).creativeActivities)).toEqual(bothNames);
  });
});

describe('two devices on one account', () => {
  async function launchOnline(uid: string) {
    const path = profilePath(uid);
    cloud.remoteWrite(path, saved(START - 60_000));
    const app = launchApp();
    await signIn(uid);
    await advance(2_000);
    expect(app.now.account.current?.ready).toBe(true);
    return { app, path };
  }

  it('merges a newer remote update with additions that are still being saved', async () => {
    const { app, path } = await launchOnline('two-1');
    const releaseWrites = cloud.holdWrites();
    await addBoth(app);
    await advance(600);
    expect(rules(cloud.get(path).memories)).toEqual(['cloud rule']);

    cloud.remoteWrite(path, saved(Date.now() + 1_000, {
      memories: [memory('m1', 'cloud rule'), memory('pc', 'pc rule')],
      creativeActivities: [{ id: 'c1', name: 'Cloud activity' }, { id: 'pc', name: 'PC activity' }],
    }));
    await advance();
    expect(rules(app.now.memories)).toEqual(['cloud rule', 'offline rule', 'pc rule']);
    expect(names(app.now.creativeActivities)).toEqual(['Cloud activity', 'Offline activity', 'PC activity']);
    await act(async () => { releaseWrites(); });
    await advance(5_000);
    expect(rules(app.now.memories)).toContain('offline rule');
    expect(rules(cloud.get(path).memories)).toContain('offline rule');
  });

  it('takes the other device\'s edit and delete when this device changed nothing', async () => {
    const { app, path } = await launchOnline('two-2');
    cloud.remoteWrite(path, saved(Date.now() + 1_000, { memories: [memory('pc', 'pc rule')] }));
    await advance();
    expect(rules(app.now.memories)).toEqual(['pc rule']);
  });

  /** Loaded, then offline: both devices add a memory, then this one reconnects. */
  async function reconnectAfterBothAdded(uid: string) {
    const { app, path } = await launchOnline(uid);
    await goOffline();
    await addBoth(app);
    cloud.remoteWrite(path, saved(Date.now() + 1_000, { memories: [memory('m1', 'cloud rule'), memory('pc', 'pc rule')] }));
    await advance(5_000);
    expect(rules(app.now.memories)).toEqual(['cloud rule', 'offline rule']);
    await goOnline();
    await advance(60_000);
    return { app, path };
  }

  it('shows both devices\' offline additions after a reconnect and uploads its own', async () => {
    const { app, path } = await reconnectAfterBothAdded('two-3');
    expect(rules(app.now.memories)).toEqual(['cloud rule', 'offline rule', 'pc rule']);
    expect(rules(cloud.get(path).memories)).toContain('offline rule');
  });

  // KNOWN BUG: the save queued while offline carries the whole list and goes out on `online` before the other
  // device's version is read, so the cloud loses `pc rule`. When this starts passing, change it to a plain `it`.
  it.fails('keeps the other device\'s addition in the cloud after a reconnect', async () => {
    const { path } = await reconnectAfterBothAdded('two-4');
    expect(rules(cloud.get(path).memories)).toContain('pc rule');
  });
});
