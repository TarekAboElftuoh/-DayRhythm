/** Sleep-solver context shared by every live plan caller, so they agree on rest and nap times. */
import { DEFAULT_SUNLIGHT_SETTINGS } from '../types/dayrhythm';
import type { GeoLocation, TravelState } from '../types/dayrhythm';
import { calculateEgyptianPrayerTimes } from '../engines/prayerEngine';
import { sunGateFrom, type SunGate } from '../engines/rhythm/sleepSolver/buildDayAnchors';
import { calendarHardBlocks, type TimedEvent } from '../engines/sunlight/calendarHardBlocks';
import { readStoredSunlight } from './sunlightStore';

/** The sun sessions to leave room for; none while travel defers sunlight. */
export function storedSunGate(travelState?: TravelState): SunGate | undefined {
  if (travelState?.active && travelState.deferredCategories?.includes('sunlight')) return undefined;
  return sunGateFrom(readStoredSunlight()?.settings ?? DEFAULT_SUNLIGHT_SETTINGS);
}

export function sleepContextFor(input: {
  location: GeoLocation;
  todayIso: string;
  timeZone: string;
  adhanLeadMinutes: number;
  calendarEvents?: TimedEvent[];
  travelState?: TravelState;
}) {
  const noon = Date.parse(`${input.todayIso}T12:00:00Z`);
  const dayAt = (days: number) => new Date(noon + days * 86_400_000);
  const prayersOn = (days: number) =>
    calculateEgyptianPrayerTimes(input.location, dayAt(days), input.adhanLeadMinutes);
  return {
    tomorrowIso: dayAt(1).toISOString().slice(0, 10),
    yesterdayPrayers: prayersOn(-1),
    tomorrowPrayers: prayersOn(1),
    extraBusy: calendarHardBlocks(input.calendarEvents ?? [], input.todayIso, input.timeZone),
    sunGate: storedSunGate(input.travelState),
  };
}
