import type { GeoLocation, TravelDurationMode, TravelState } from '../../types/dayrhythm';

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function normalizeDurationMode(mode: TravelDurationMode): TravelDurationMode {
  if (
    mode === 'until_return' ||
    mode === '1d' ||
    mode === '2d' ||
    mode === '7d' ||
    mode === '14d' ||
    mode === 'custom_date'
  ) {
    return mode;
  }
  if (mode === 'today') return '1d';
  if (mode === 'tomorrow') return '2d';
  return 'until_return';
}

/** Travel still applies on `iso`. The return date itself is already a normal day (same rule as auto-expiry). */
export function isTravelActiveOn(travel: TravelState | undefined, iso: string): boolean {
  return Boolean(travel?.active && (!travel.returnDate || iso < travel.returnDate));
}

export function pausedHabitIdsOn(travel: TravelState | undefined, iso: string): ReadonlySet<string> {
  return new Set(isTravelActiveOn(travel, iso) ? travel?.deferredHabitIds ?? [] : []);
}

/** Scheduling view only: never write the result back to stored habits. */
export function filterTravelPausedHabits<T extends { id: string }>(
  habits: T[],
  travel: TravelState | undefined,
  iso: string
): T[] {
  const paused = pausedHabitIdsOn(travel, iso);
  return paused.size === 0 ? habits : habits.filter((h) => !paused.has(h.id));
}

export function resolveLocationOn(
  travel: TravelState | undefined,
  home: GeoLocation,
  iso: string
): GeoLocation {
  return travel && isTravelActiveOn(travel, iso) ? travel.location : home;
}

export function buildTravelReset(prev: TravelState, homeLocation: GeoLocation): TravelState {
  return {
    ...prev,
    active: false,
    location: homeLocation,
    distanceKm: 0,
    returnDate: undefined,
    deferredCategories: [],
    deferredMedIds: [],
    deferredHabitIds: [],
    updatedAt: Date.now(),
  };
}
