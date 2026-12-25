// @vitest-environment happy-dom
/** Two devices change different settings of the same profile while one of them is offline or still saving. */
import { act } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => import('./fakeFirestore'));
vi.mock('../../firebase/core', async () => (await import('./fakeAccount')).firebaseCore);
vi.mock('../../services/googleCalendarAuth', async (original) =>
  ({ ...await original<object>(), ...(await import('./fakeAccount')).calendarAuth }));
vi.mock('../../services/googleDriveStorage', async (original) =>
  ({ ...await original<object>(), ...(await import('./fakeAccount')).driveStorage }));

import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { completedKey, todayStamp } from '../../utils/completedStore';
import { saveSpecialFastDecision } from '../../utils/specialFastDecisions';
import { sanitizeLifeProfile } from '../sanitizers';
import { cloud } from './fakeFirestore';
import { advance, endScenario, goOffline, goOnline, launchApp, profilePath, signIn, START, startScenario } from './launchApp';

beforeEach(startScenario);
afterEach(endScenario);

type Profile = ReturnType<typeof sanitizeLifeProfile>;
const base = sanitizeLifeProfile({ ...DEFAULT_LIFE_PROFILE, adhanLeadMinutes: 10, cupSizeMl: 250 });
const mine = (app: ReturnType<typeof launchApp>, change: Partial<Profile>) =>
  app.do((a) => a.updateLifeProfileLocal((prev) => ({ ...prev, ...change })));
const theirs = (path: string, change: Partial<Profile>, at = Date.now() + 1_000) =>
  cloud.remoteWrite(path, { lifeProfile: change, updatedAtMs: at, fieldUpdatedAtMs: { lifeProfile: at } });

async function launch(uid: string) {
  const path = profilePath(uid);
  cloud.remoteWrite(path, { lifeProfile: base, updatedAtMs: START - 60_000 });
  const app = launchApp();
  await signIn(uid);
  await advance(2_000);
  expect(app.now.lifeProfile).toMatchObject({ adhanLeadMinutes: 10, cupSizeMl: 250 });
  return { app, path };
}

it('keeps both devices\' settings after an offline change and a reconnect', async () => {
  const { app, path } = await launch('set-1');
  await goOffline();
  await mine(app, { adhanLeadMinutes: 20 });
  theirs(path, { cupSizeMl: 400 });
  await goOnline();
  await advance(5_000);
  const both = { adhanLeadMinutes: 20, cupSizeMl: 400 };
  expect(cloud.get(path).lifeProfile).toMatchObject(both);
  expect(app.now.lifeProfile).toMatchObject(both);
});

it('keeps a pending change on screen when another device\'s update arrives first', async () => {
  const { app, path } = await launch('set-2');
  const release = cloud.holdWrites();
  await mine(app, { adhanLeadMinutes: 20 });
  await advance(600);
  theirs(path, { cupSizeMl: 400 });
  await advance();
  const both = { adhanLeadMinutes: 20, cupSizeMl: 400 };
  expect(app.now.lifeProfile).toMatchObject(both);
  await act(async () => { release(); });
  await advance(5_000);
  expect(cloud.get(path).lifeProfile).toMatchObject(both);
  expect(app.now.lifeProfile).toMatchObject(both);
});

it('the newer change wins when both devices changed the same setting', async () => {
  const { app, path } = await launch('set-3');
  await goOffline();
  await mine(app, { adhanLeadMinutes: 20, cupSizeMl: 300 });
  theirs(path, { adhanLeadMinutes: 5 }, Date.now() + 1_000);
  await goOnline();
  await advance(5_000);
  const agreed = { adhanLeadMinutes: 5, cupSizeMl: 300 };
  expect(cloud.get(path).lifeProfile).toMatchObject(agreed);
  expect(app.now.lifeProfile).toMatchObject(agreed);
});

it('changing a setting and changing it back ends on the original value', async () => {
  const { app, path } = await launch('set-4');
  const release = cloud.holdWrites();
  await mine(app, { adhanLeadMinutes: 20 });
  await advance(600);
  await mine(app, { adhanLeadMinutes: 10 });
  await act(async () => { release(); });
  await advance(5_000);
  expect(cloud.get(path).lifeProfile).toMatchObject({ adhanLeadMinutes: 10 });
  expect(app.now.lifeProfile).toMatchObject({ adhanLeadMinutes: 10 });
});

it('app settings merge the same way, and this device\'s location is still sent', async () => {
  const path = profilePath('set-5');
  const prefs = { phoneChargeLimitPct: 80, waterRemindersEnabled: true };
  cloud.remoteWrite(path, { lifeProfile: base, appSettings: prefs, updatedAtMs: START - 60_000 });
  const app = launchApp();
  await signIn('set-5');
  await advance(2_000);
  await goOffline();
  await app.do((a) => a.updateAppSettings({ phoneChargeLimitPct: 90 }));
  await mine(app, { currentCityName: 'Alexandria' });
  const at = Date.now() + 1_000;
  cloud.remoteWrite(path, { appSettings: { waterRemindersEnabled: false }, updatedAtMs: at, fieldUpdatedAtMs: { appSettings: at } });
  await goOnline();
  await advance(5_000);
  expect(cloud.get(path).appSettings).toMatchObject({ phoneChargeLimitPct: 90, waterRemindersEnabled: false });
  expect((cloud.get(path).lifeProfile as Profile).currentCityName).toBe('Alexandria');
});

const tick = (id: string) => completedKey(todayStamp(), id);
const ticks = (ids: Record<string, boolean>) => Object.fromEntries(Object.entries(ids).map(([id, done]) => [tick(id), done]));
async function launchWithTicks(uid: string) {
  const path = profilePath(uid);
  cloud.remoteWrite(path, { completedOverrides: ticks({ walk: true, read: false }), updatedAtMs: START - 60_000 });
  const app = launchApp();
  await signIn(uid);
  await advance(2_000);
  expect(app.now.completedOverrides).toEqual(ticks({ walk: true, read: false }));
  const remote = (change: Record<string, boolean>) => {
    const at = Date.now() + 1_000;
    cloud.remoteWrite(path, { completedOverrides: ticks(change), updatedAtMs: at, fieldUpdatedAtMs: { completedOverrides: at } });
  };
  return { app, path, remote };
}

it('an item unticked on another device stays unticked after this one ticks something offline', async () => {
  const { app, path, remote } = await launchWithTicks('tick-1');
  await goOffline();
  await app.do((a) => a.handleToggleComplete('read'));
  remote({ walk: false });
  await goOnline();
  await advance(5_000);
  expect(cloud.get(path).completedOverrides).toEqual(ticks({ walk: false, read: true }));
  expect(app.now.completedOverrides).toEqual(ticks({ walk: false, read: true }));
});

it('a pending tick stays on screen while another device\'s update arrives, and both are saved', async () => {
  const { app, path, remote } = await launchWithTicks('tick-2');
  const release = cloud.holdWrites();
  await app.do((a) => a.handleToggleComplete('read'));
  await advance(600);
  remote({ walk: false, pray: true });
  await advance();
  const all = ticks({ walk: false, read: true, pray: true });
  expect(app.now.completedOverrides).toEqual(all);
  await act(async () => { release(); });
  await advance(5_000);
  expect(cloud.get(path).completedOverrides).toEqual(all);
});

it('ticking and unticking while the save is on the way ends unticked', async () => {
  const { app, path } = await launchWithTicks('tick-3');
  const release = cloud.holdWrites();
  await app.do((a) => a.handleToggleComplete('read'));
  await advance(600);
  await app.do((a) => a.handleToggleComplete('read'));
  await act(async () => { release(); });
  await advance(5_000);
  expect(cloud.get(path).completedOverrides).toEqual(ticks({ walk: true, read: false }));
  expect(app.now.completedOverrides).toEqual(ticks({ walk: true, read: false }));
});

it('special-fast answers for different days from both devices are kept', async () => {
  const path = profilePath('fast-1');
  cloud.remoteWrite(path, { specialFastDecisions: { '2027-05-15': 'fasting' }, updatedAtMs: START - 60_000 });
  const app = launchApp();
  await signIn('fast-1');
  await advance(2_000);
  await goOffline();
  await app.do(() => saveSpecialFastDecision('2027-06-15', 'fasting'));
  const at = Date.now() + 1_000;
  cloud.remoteWrite(path, { specialFastDecisions: { '2027-05-15': 'normal' }, updatedAtMs: at, fieldUpdatedAtMs: { specialFastDecisions: at } });
  await goOnline();
  await advance(5_000);
  const both = { '2027-05-15': 'normal', '2027-06-15': 'fasting' };
  expect(cloud.get(path).specialFastDecisions).toEqual(both);
  expect(app.now.specialFastDecisions).toEqual(both);
});
