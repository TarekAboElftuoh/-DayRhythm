import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => import('../../app/syncScenario/fakeFirestore'));
vi.mock('../../firebase/core', () => ({ db: {} }));

import { cloud } from '../../app/syncScenario/fakeFirestore';
import { sanitizeTravelState } from '../../app/sanitizers';
import { HOME_LOCATION } from '../../engines/prayerEngine';
import { dropFromOverlapPairs } from '../../engines/rhythm/habitOverlap';
import { buildTravelReset } from '../../engines/schedule/travelPause';
import { sanitizeDynamicHabit } from '../../firebase/habitSanitizers';
import type { UserSettingsPayload } from './types';
import { enqueueCloudSettingsSave } from './hydrationAndSettings';

// Like the real SDK, the fake rejects `undefined` at any depth.
let uid = '';
let run = 0;
const save = (patch: Partial<UserSettingsPayload>) => enqueueCloudSettingsSave(uid, patch, true);
const profile = () => cloud.get(`users/${uid}/settings/profile`);
const trip = sanitizeTravelState({ active: true, durationMode: 'custom_date', returnDate: '2027-01-05', updatedAt: 1 });
const openTrip = sanitizeTravelState({ active: true, durationMode: 'until_return', updatedAt: 3 });
const habit = sanitizeDynamicHabit({ id: 'h2', title: 'مشي', status: 'active', anchor: 'duha', durationMin: 10, allowOverlapWith: ['h1'] });

beforeEach(() => {
  uid = `u${run += 1}`;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

it('saves the end of a trip and clears its return date, so a later open trip has none', async () => {
  expect(await save({ travelState: trip })).toBe(true);
  expect(profile().travelState).toMatchObject({ active: true, returnDate: '2027-01-05' });
  void save({ travelState: buildTravelReset(trip, HOME_LOCATION) });
  await vi.waitFor(() => expect(profile().travelState).toMatchObject({ active: false }), 400);
  expect(profile().travelState).not.toHaveProperty('returnDate');
  void save({ travelState: openTrip });
  await vi.waitFor(() => expect(profile().travelState).toMatchObject({ active: true }), 400);
  expect(profile().travelState).not.toHaveProperty('returnDate');
});

it('clears an old return date even when the field is missing, as after a restart', async () => {
  await save({ travelState: trip });
  const { returnDate: _gone, ...reloaded } = openTrip;
  void save({ travelState: reloaded });
  await vi.waitFor(() => expect(profile().travelState).not.toHaveProperty('returnDate'), 400);
});

it.each([
  ['deleting a paired habit', () => dropFromOverlapPairs([habit], 'h1')],
  ['allowing overlap again', () => [{ ...habit, lockMerge: undefined }]],
])('%s neither fails nor blocks the settings saved after it', async (_name, edited) => {
  void save({ habits: edited() });
  void save({ quietMode: 'silent_all' });
  await vi.waitFor(() => expect(profile()).toMatchObject({ quietMode: 'silent_all', habits: [{ id: 'h2' }] }), 400);
});
