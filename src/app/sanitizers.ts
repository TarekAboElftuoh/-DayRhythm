import { sanitizeLifeProfile as firebaseSanitizeLifeProfile } from '../firebase/profileSanitizers';
import { sanitizeRhythmPayload as firebaseSanitizeRhythmPayload } from '../firebase/habitSanitizers';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import type { SanctuarySilenceMode } from '../services/cloudState/types';
import type { LifeProfile, TravelState } from '../types/dayrhythm';
import { HOME_LOCATION } from '../engines/prayerEngine';
import { safeTimeZone } from '../engines/prayer/browserTimeZone';
import { SCHEMA_VERSION } from '../utils/schemaMigration';
import { VALID_TRAVEL_DEFERRABLE, VALID_TRAVEL_DURATION_MODES } from '../utils/settingsPatch/constants';

const withSafeZone = (location: TravelState['location']): TravelState['location'] =>
  location.timeZone ? { ...location, timeZone: safeTimeZone(location.timeZone) } : location;

const inRange = (n: unknown, max: number): boolean => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max;

export function sanitizeTravelState(raw: Partial<TravelState> | null | undefined): TravelState {
  const located = Boolean(raw?.location && inRange(raw.location.lat, 90) && inRange(raw.location.lng, 180));
  return {
    // A trip to nowhere would give no prayer times at all: fall back to home, not to a trip in the default city.
    active: Boolean(raw?.active) && (located || !raw?.location),
    location: raw?.location && located ? withSafeZone(raw.location) : HOME_LOCATION,
    distanceKm: typeof raw?.distanceKm === 'number' && Number.isFinite(raw.distanceKm) ? Math.max(0, raw.distanceKm) : 0,
    durationMode: raw?.durationMode && VALID_TRAVEL_DURATION_MODES.has(raw.durationMode) ? raw.durationMode : 'until_return',
    // Compared as text with today's date: anything else would never expire.
    returnDate: typeof raw?.returnDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.returnDate) ? raw.returnDate : undefined,
    deferredCategories: Array.isArray(raw?.deferredCategories)
      ? raw.deferredCategories.filter((c) => VALID_TRAVEL_DEFERRABLE.has(c)) : [],
    deferredMedIds: Array.isArray(raw?.deferredMedIds) ? raw.deferredMedIds : [],
    deferredHabitIds: Array.isArray(raw?.deferredHabitIds) ? raw.deferredHabitIds : [],
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : 0,
    postponedTaskIds: Array.isArray(raw?.postponedTaskIds) ? raw.postponedTaskIds : ['room_cleanup'],
    enabledWorkTaskIds: Array.isArray(raw?.enabledWorkTaskIds)
      ? raw.enabledWorkTaskIds
      : ['deep_work_1', 'deep_work_2', 'practical_work_3', 'light_workout'],
  };
}

const VALID_SANCTUARY_SILENCE_MODES: ReadonlyArray<SanctuarySilenceMode> = [
  'silent_inbox',
  'silent_notif',
  'vibrate_notif',
  'hide_all',
];

export function sanitizeLifeProfile(raw: Partial<LifeProfile> | undefined): LifeProfile {
  const base = firebaseSanitizeLifeProfile(raw);
  const rawMode = raw?.sanctuarySilenceMode;
  const sanctuarySilenceMode: SanctuarySilenceMode = VALID_SANCTUARY_SILENCE_MODES.includes(
    rawMode as SanctuarySilenceMode
  )
    ? (rawMode as SanctuarySilenceMode)
    : 'silent_inbox';
  const bedtime24 =
    typeof raw?.bedtime24 === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.bedtime24.trim())
      ? raw.bedtime24.trim()
      : raw?.bedtime24 === ''
        ? ''
        : undefined;
  const fastingWhiteDays =
    typeof raw?.fastingWhiteDays === 'boolean' ? raw.fastingWhiteDays : undefined;

  return {
    ...base,
    ...(bedtime24 !== undefined ? { bedtime24 } : {}),
    ...(fastingWhiteDays !== undefined ? { fastingWhiteDays } : {}),
    sanctuarySilenceMode,
    schemaVersion: SCHEMA_VERSION,
  };
}

export function sanitizeRhythmPayload(payload: SyncedRhythmPayload): SyncedRhythmPayload {
  const clean = firebaseSanitizeRhythmPayload(payload);
  return {
    ...clean,
    lifeProfile: sanitizeLifeProfile(payload.lifeProfile),
  };
}
