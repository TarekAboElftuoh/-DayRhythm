import type { GeoLocation, LifeProfile, TravelDurationMode, TravelState, TravelStatePatch } from '../types/dayrhythm';
import { getDateIsoInTimeZone, getTimeZoneUtcOffsetHours, resolveOfflineCityName } from '../engines/prayerEngine';
import { findCityByName, nearestCityTimeZone } from '../engines/prayer/cityLookup';
import { addDaysIso, normalizeDurationMode } from '../engines/schedule/travelPause';

const DEFAULT_TRIP_DAYS = 3;
const MODE_DAYS: Partial<Record<TravelDurationMode, number>> = { '1d': 1, '2d': 2, '7d': 7, '14d': 14 };

const isTimeZone = (tz: string | undefined): tz is string => {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

function makeLocation(name: string, lat: number, lng: number, timeZone: string): GeoLocation {
  return {
    id: `travel_${lat}_${lng}`,
    nameAr: name,
    nameEn: name,
    lat,
    lng,
    tzOffsetHours: getTimeZoneUtcOffsetHours(timeZone),
    timeZone,
  };
}

/** Destination coordinates for the patch. null = a place was named that cannot be located. */
function resolveDestination(prev: TravelState, tp: TravelStatePatch, home: GeoLocation): GeoLocation | null {
  const { cityName, lat, lng } = tp;
  const match = cityName ? findCityByName(cityName) : null;
  if (typeof lat === 'number' && typeof lng === 'number') {
    const timeZone = isTimeZone(tp.timeZone) ? tp.timeZone : nearestCityTimeZone(lat, lng);
    if (!timeZone) return null;
    return makeLocation(cityName ?? resolveOfflineCityName(lat, lng, timeZone), lat, lng, timeZone);
  }
  if (!cityName) return prev.active ? prev.location : home;
  if (prev.active && prev.location.nameAr === cityName) return prev.location;
  return match ? makeLocation(cityName, match.lat, match.lng, match.timeZone) : null;
}

/** An open-ended trip only when asked for; otherwise the return date is always in the future. */
function resolveSchedule(
  prev: TravelState,
  tp: TravelStatePatch,
  todayIso: string
): { durationMode: TravelDurationMode; returnDate?: string } {
  if (tp.returnDate && tp.returnDate > todayIso) return { durationMode: 'custom_date', returnDate: tp.returnDate };
  if (tp.durationMode) {
    const mode = normalizeDurationMode(tp.durationMode);
    if (mode === 'until_return') return { durationMode: mode };
    return { durationMode: mode, returnDate: addDaysIso(todayIso, MODE_DAYS[mode] ?? DEFAULT_TRIP_DAYS) };
  }
  if (prev.active && !tp.returnDate) {
    const mode = normalizeDurationMode(prev.durationMode);
    if (mode === 'until_return') return { durationMode: mode };
    if (prev.returnDate && prev.returnDate > todayIso) return { durationMode: mode, returnDate: prev.returnDate };
  }
  return { durationMode: 'custom_date', returnDate: addDaysIso(todayIso, DEFAULT_TRIP_DAYS) };
}

/** Next travel state for a Gemini start/edit-trip patch, or null if the destination is unknown. */
export function buildTravelFromPatch(
  prev: TravelState,
  tp: TravelStatePatch,
  profile: LifeProfile,
  now: Date = new Date()
): TravelState | null {
  const home = makeLocation(profile.currentCityName, profile.currentLat, profile.currentLng, profile.currentTimeZone);
  const location = resolveDestination(prev, tp, home);
  if (!location) return null;
  // Destination zone: expiry compares the return date against "today" there once the trip is applied.
  const todayIso = getDateIsoInTimeZone(location.timeZone || profile.currentTimeZone, now);
  // A new trip inherits nothing from the previous one.
  const carried = prev.active ? prev : undefined;
  const { durationMode, returnDate } = resolveSchedule(prev, tp, todayIso);
  return {
    ...prev,
    durationMode,
    returnDate,
    // Naming a place starts a trip; a date or a pause list alone only edits a running one.
    active: tp.active ?? (prev.active || Boolean(tp.cityName) || typeof tp.lat === 'number'),
    location,
    distanceKm: tp.distanceKm ?? carried?.distanceKm ?? 0,
    deferredCategories: tp.deferredCategories ?? carried?.deferredCategories ?? [],
    deferredMedIds: tp.deferredMedIds ?? carried?.deferredMedIds ?? [],
    deferredHabitIds: carried?.deferredHabitIds ?? [],
  };
}
