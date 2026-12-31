// @vitest-environment happy-dom
/** A list that cannot be read locally is not a list the user emptied: it must not delete the cloud copy. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => import('../../../app/syncScenario/fakeFirestore'));
vi.mock('../../../firebase/core', async () => (await import('../../../app/syncScenario/fakeAccount')).firebaseCore);
vi.mock('../../googleCalendarAuth', async (original) =>
  ({ ...await original<object>(), ...(await import('../../../app/syncScenario/fakeAccount')).calendarAuth }));
vi.mock('../../googleDriveStorage', async (original) =>
  ({ ...await original<object>(), ...(await import('../../../app/syncScenario/fakeAccount')).driveStorage }));

import { cloud } from '../../../app/syncScenario/fakeFirestore';
import {
  advance, endScenario, goOffline, goOnline, launchApp, memory, names, profilePath, rules, signIn, START, startScenario,
} from '../../../app/syncScenario/launchApp';
import { CREATIVE_STORAGE_KEY, MEMORIES_STORAGE_KEY } from '../../../utils/appHelpers/storage';

beforeEach(startScenario);
afterEach(endScenario);

describe('unreadable local lists on an account that already synced', () => {
  it('an offline add afterwards keeps the cloud items', async () => {
    const path = profilePath('cut-1');
    cloud.remoteWrite(path, {
      memories: [memory('m1', 'cloud rule')], creativeActivities: [{ id: 'c1', name: 'Cloud activity' }],
      updatedAtMs: START - 60_000,
    });
    const first = launchApp();
    await signIn('cut-1');
    await advance(3_000);
    expect(rules(first.now.memories)).toEqual(['cloud rule']);
    first.close();

    for (const key of [MEMORIES_STORAGE_KEY, CREATIVE_STORAGE_KEY]) {
      localStorage.setItem(key, localStorage.getItem(key)!.slice(0, -5));
    }
    await goOffline();
    const app = launchApp();
    await signIn('cut-1');
    await app.do((a) => a.handleAddMemory({ category: 'general', ruleText: 'offline rule' }));
    await app.do((a) => a.handleAddCreativeActivity({ name: 'Offline activity', weeklyGoalSessions: 2, sessionMinutes: 30 }));
    await goOnline();
    await advance(10_000);

    expect(rules(cloud.get(path).memories)).toEqual(expect.arrayContaining(['cloud rule', 'offline rule']));
    expect(names(cloud.get(path).creativeActivities)).toEqual(['Cloud activity', 'Offline activity']);
    expect(rules(app.now.memories)).toContain('cloud rule');
  });
});
