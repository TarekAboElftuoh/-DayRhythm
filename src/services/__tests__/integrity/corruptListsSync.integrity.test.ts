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
import { MEDS_STORAGE_KEY } from '../../../hooks/medications/storage';
import { CREATIVE_STORAGE_KEY, HABITS_STORAGE_KEY, MEMORIES_STORAGE_KEY } from '../../../utils/appHelpers/storage';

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

describe('unreadable medication and habit lists', () => {
  it('an offline add afterwards keeps the cloud medicines and habits', async () => {
    const path = profilePath('cut-2');
    cloud.remoteWrite(path, {
      medications: [{ id: 'm_cloud', name: 'Cloud med', time24: '08:00', times24: ['08:00'] }],
      habits: [{ id: 'h_cloud', title: 'Cloud habit', completedDates: [] }],
      medicationsUpdatedAt: START - 60_000, habitsUpdatedAt: START - 60_000, updatedAtMs: START - 60_000,
    });
    const first = launchApp();
    await signIn('cut-2');
    await advance(3_000);
    expect(first.now.medications.map((m) => m.name)).toEqual(['Cloud med']);
    expect(first.now.habits.map((h) => h.title)).toEqual(['Cloud habit']);
    first.close();

    for (const key of [MEDS_STORAGE_KEY, HABITS_STORAGE_KEY]) {
      localStorage.setItem(key, localStorage.getItem(key)!.slice(0, -5));
    }
    await goOffline();
    const app = launchApp();
    await signIn('cut-2');
    await app.do((a) => a.handleAddMedication({ name: 'Offline med', time24: '09:00' }));
    await app.do((a) => a.handleAddHabit({ title: 'Offline habit' } as never));
    await goOnline();
    await advance(20_000);

    const doc = cloud.get(path) as { medications: Array<{ name: string }>; habits: Array<{ title: string }> };
    expect(doc.medications.map((m) => m.name).sort()).toEqual(['Cloud med', 'Offline med']);
    expect(doc.habits.map((h) => h.title).sort()).toEqual(['Cloud habit', 'Offline habit']);
    expect(app.now.medications.map((m) => m.name)).toContain('Cloud med');
    expect(app.now.habits.map((h) => h.title)).toContain('Cloud habit');
  });
});
