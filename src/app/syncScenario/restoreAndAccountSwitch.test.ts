// @vitest-environment happy-dom
/** Audit 3.3: the app's real sync hooks, rendered by React, through a backup restore and an account change. */
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => import('./fakeFirestore'));
vi.mock('../../firebase/core', async () => (await import('./fakeAccount')).firebaseCore);
vi.mock('../../services/googleCalendarAuth', async (original) =>
  ({ ...await original<object>(), ...(await import('./fakeAccount')).calendarAuth }));
vi.mock('../../services/googleDriveStorage', async (original) =>
  ({ ...await original<object>(), ...(await import('./fakeAccount')).driveStorage }));

import { sanitizeCreativeActivityItem, sanitizeDynamicHabit, sanitizeMedicationItem } from '../../firebase';
import { PRE_RESTORE_SNAPSHOT_KEY } from '../../utils/appHelpers/storage';
import { account } from './fakeAccount';
import { cloud } from './fakeFirestore';
import {
  advance, endScenario, goOffline, goOnline, launchApp, memory, names, profilePath, rules, signIn, START, startScenario,
} from './launchApp';

beforeEach(startScenario);
afterEach(endScenario);

const stored = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const med = (id: string, time: string) => sanitizeMedicationItem({ id, name: id, time24: time, times24: [time] });
const ids = (list: unknown) => (list as Array<{ id: string }>).map((i) => i.id).sort();

describe('restoring a backup file', () => {
  const LISTS = ['medications', 'habits', 'memories', 'creativeActivities'] as const;
  const file = JSON.stringify({
    app: 'DayRhythm', version: 3,
    medications: [med('shared', '21:00'), med('from-file', '10:00')],
    habits: [{ id: 'shared', title: 'File' }],
    memories: [memory('shared', 'file text'), memory('from-file', 'file only')],
    creativeActivities: [{ id: 'from-file', name: 'File activity' }],
  });

  async function restore(uid: string, mode: 'merge' | 'replace') {
    const path = profilePath(uid);
    account.token = 'google-token';
    cloud.remoteWrite(path, {
      medications: [med('shared', '08:00'), med('device', '09:00')], medicationsUpdatedAt: START - 60_000,
      habits: [sanitizeDynamicHabit({ id: 'shared', title: 'Device' }), sanitizeDynamicHabit({ id: 'device', title: 'Device only' })],
      memories: [memory('shared', 'device text'), memory('device', 'device only')],
      creativeActivities: [sanitizeCreativeActivityItem({ id: 'device', name: 'Device activity' })], updatedAtMs: START - 60_000,
    });
    const app = launchApp();
    await signIn(uid);
    await advance(2_000);
    expect(app.now.account.current?.ready).toBe(true);
    const lists = (source: object) => Object.fromEntries(LISTS.map((key) => [key, stored((source as Record<string, unknown>)[key])]));
    const before = lists(app.now);
    account.driveSaves.length = 0;
    await app.do(async (a) => expect((await a.handleImportBackupJson(file, mode)).ok).toBe(true));
    await advance(5_000);
    return { app, before, lists, path };
  }

  it.each(['merge', 'replace'] as const)('%s keeps a snapshot and sends the cloud what stays on the device', async (mode) => {
    const { app, before, lists, path } = await restore(`restore-${mode}`, mode);
    const kept = lists(app.now);
    expect(kept).not.toEqual(before);
    expect(lists(JSON.parse(localStorage.getItem(PRE_RESTORE_SNAPSHOT_KEY)!) as object)).toEqual(before);
    expect(lists(cloud.get(path))).toEqual(kept);
    expect(account.driveSaves.length).toBeGreaterThan(0);
    expect(lists(account.driveSaves[0])).toEqual(kept);
  });

  it('merge adds to the device and replace follows the file', async () => {
    const merged = (await restore('restore-3', 'merge')).app;
    expect(rules(merged.now.memories)).toEqual(['device only', 'device text', 'file only']);
    expect(ids(merged.now.medications)).toEqual(['device', 'from-file', 'shared']);
    expect(merged.now.medications.find((m) => m.id === 'shared')?.time24).toBe('08:00');
    merged.close();
    const replaced = (await restore('restore-4', 'replace')).app;
    expect(rules(replaced.now.memories)).toEqual(['file only', 'file text']);
    expect(ids(replaced.now.medications)).toEqual(['from-file', 'shared']);
    expect(replaced.now.medications.find((m) => m.id === 'shared')?.time24).toBe('21:00');
    expect(ids(replaced.now.habits)).toEqual(['shared']);
  });
});

describe('changing accounts', () => {
  const accountDoc = (who: string) => ({
    memories: [memory(`${who}-m`, `${who} rule`)], creativeActivities: [{ id: `${who}-c`, name: `${who} activity` }],
    medications: [med(`${who}-med`, '08:00')], medicationsUpdatedAt: START - 60_000, updatedAtMs: START - 60_000,
  });
  const onDisk = (text: string) => Object.keys(localStorage).filter((k) => localStorage.getItem(k)?.includes(text));
  const mentions = (value: unknown, who: string) => JSON.stringify(value).includes(who);
  function twoAccounts(a: string, b: string) {
    cloud.remoteWrite(profilePath(a), accountDoc(a));
    cloud.remoteWrite(profilePath(b), accountDoc(b));
  }
  const shown = (app: ReturnType<typeof launchApp>) => {
    const { memories, creativeActivities, medications } = app.now;
    return { memories, creativeActivities, medications };
  };

  it('A to B shows only B, closes A\'s listeners and ignores a late snapshot of A', async () => {
    twoAccounts('ali', 'badr');
    const app = launchApp();
    await signIn('ali');
    await advance(2_000);
    expect(rules(app.now.memories)).toEqual(['ali rule']);
    expect(cloud.openListeners('users/ali')).toContain(profilePath('ali'));

    await signIn('badr');
    await advance(2_000);
    expect(cloud.openListeners('users/ali')).toEqual([]);
    cloud.remoteWrite(profilePath('ali'), { memories: [memory('late', 'ali late rule')], updatedAtMs: Date.now() + 5_000 });
    await act(async () => { cloud.deliverLate(profilePath('ali')); cloud.deliverLate('users/ali'); });
    await advance(5_000);
    expect(rules(app.now.memories)).toEqual(['badr rule']);
    expect(names(app.now.creativeActivities)).toEqual(['badr activity']);
    expect(mentions(shown(app), 'ali')).toBe(false);
    expect(mentions(cloud.get(profilePath('badr')), 'ali')).toBe(false);
  });

  it('A to a brand-new account shows and uploads nothing of A', async () => {
    twoAccounts('aziz', 'unused');
    const app = launchApp();
    await signIn('aziz');
    await advance(2_000);
    expect(mentions(shown(app), 'aziz')).toBe(true);
    const release = cloud.holdReads();
    await signIn('newcomer');
    expect(mentions(shown(app), 'aziz')).toBe(false);
    await act(async () => { release(); });
    await advance(5_000);
    expect(app.now.account.current?.ready).toBe(true);
    expect(mentions(shown(app), 'aziz')).toBe(false);
    expect(mentions(cloud.get(profilePath('newcomer')), 'aziz')).toBe(false);
  });

  it('drops A\'s first read when it answers after the switch', async () => {
    twoAccounts('amal', 'basma');
    const release = cloud.holdReads();
    const app = launchApp();
    await signIn('amal');
    await signIn('basma');
    await act(async () => { release(); });
    await advance(5_000);
    expect(rules(app.now.memories)).toEqual(['basma rule']);
    expect(mentions(shown(app), 'amal')).toBe(false);
    expect(mentions(cloud.get(profilePath('basma')), 'amal')).toBe(false);
  });

  it('saves an edit made just before the switch to A, never to B', async () => {
    twoAccounts('anas', 'bilal');
    const app = launchApp();
    await signIn('anas');
    await advance(2_000);
    await app.do((a) => a.handleAddMemory({ category: 'general', ruleText: 'anas last rule' }));
    await signIn('bilal');
    await advance(5_000);
    expect(rules(cloud.get(profilePath('anas')).memories)).toEqual(['anas last rule', 'anas rule']);
    expect(rules(app.now.memories)).toEqual(['bilal rule']);
    expect(mentions(cloud.get(profilePath('bilal')), 'anas')).toBe(false);
  });

  it('signing out clears what was on screen and stops listening', async () => {
    twoAccounts('adam', 'unused');
    const app = launchApp();
    await signIn('adam');
    await advance(2_000);
    await app.do((a) => a.handleGoogleSignOut());
    await advance(5_000);
    expect(app.now.account.current).toBeNull();
    expect(app.now.firebaseUser).toBeNull();
    expect(cloud.openListeners('users/adam')).toEqual([]);
    expect(mentions(shown(app), 'adam')).toBe(false);
    await act(async () => { cloud.deliverLate(profilePath('adam')); });
    await advance(5_000);
    expect(mentions(shown(app), 'adam')).toBe(false);
    expect(rules(cloud.get(profilePath('adam')).memories)).toEqual(['adam rule']);
    expect(onDisk('adam rule')).toEqual([]);
  });

  it('signing out right after an edit uploads it first and leaves nothing on disk', async () => {
    twoAccounts('amir', 'unused');
    const app = launchApp();
    await signIn('amir');
    await advance(2_000);
    await app.do((a) => a.handleAddMemory({ category: 'general', ruleText: 'amir last rule' }));
    expect(rules(cloud.get(profilePath('amir')).memories)).toEqual(['amir rule']); // still waiting in the queue
    await app.do((a) => a.handleGoogleSignOut());
    expect(rules(cloud.get(profilePath('amir')).memories)).toEqual(['amir last rule', 'amir rule']);
    expect(onDisk('amir last rule')).toEqual([]);
    expect(onDisk('amir rule')).toEqual([]);
  });

  it('signing out offline keeps only the unsaved edit and uploads it at the next sign-in', async () => {
    twoAccounts('asma', 'unused');
    const app = launchApp();
    await signIn('asma');
    await advance(2_000);
    await goOffline();
    await app.do((a) => a.handleAddMemory({ category: 'general', ruleText: 'asma offline rule' }));
    await app.do((a) => a.handleGoogleSignOut());
    expect(onDisk('asma offline rule')).toEqual(['dayrhythm_settings_outbox_v1:asma']);
    expect(onDisk('asma rule')).toEqual([]);
    expect(app.now.toastMessage).toContain('لم تصل للسحابة');
    app.close();

    const again = launchApp();
    await goOnline();
    await signIn('asma');
    await advance(5_000);
    expect(rules(again.now.memories)).toEqual(['asma offline rule', 'asma rule']);
    expect(rules(cloud.get(profilePath('asma')).memories)).toEqual(['asma offline rule', 'asma rule']);
    await again.do((a) => a.handleGoogleSignOut());
    expect(onDisk('asma')).toEqual(['dayrhythm_account_uid_v1']); // the id only: it stops prefs from seeding another account
  });
});
