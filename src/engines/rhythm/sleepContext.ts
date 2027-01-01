/** Sleep-solver context shared by every live plan caller, so they agree on rest and nap times. */
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import type { GeoLocation, TravelState } from '../../types/dayrhythm';
import { calculateEgyptianPrayerTimes } from '../prayerEngine';
import { sunGateFrom, type SunGate } from './sleepSolver/buildDayAnchors';
import { calendarHardBlocks, calendarTailBlocks, type TimedEvent } from '../sunlight/calendarHardBlocks';
import { readStoredSunlight } from '../sunlight/sunlightStore';
import { isTravelActiveOn } from '../schedule/travelPause';
import { localNoon } from '../prayer/localNoon';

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
  const isoAt = (days: number) => new Date(noon + days * 86_400_000).toISOString().slice(0, 10);
  const prayersOn = (days: number) =>
    calculateEgyptianPrayerTimes(input.location, localNoon(isoAt(days), input.location.timeZone), input.adhanLeadMinutes);
  // Events put off by a trip no longer shape the night, same as in tomorrow's preview.
  const paused = isTravelActiveOn(input.travelState, input.todayIso) && input.travelState?.deferredCategories?.includes('calendar');
  const events = paused ? [] : input.calendarEvents ?? [];
  const yesterdayIso = isoAt(-1);
  const tomorrowIso = isoAt(1);
  const dayBeforeIso = isoAt(-2);
  return {
    tomorrowIso,
    dayBeforePrayers: prayersOn(-2),
    yesterdayPrayers: prayersOn(-1),
    tomorrowPrayers: prayersOn(1),
    extraBusy: [
      ...calendarHardBlocks(events, input.todayIso, input.timeZone),
      ...calendarTailBlocks(events, input.todayIso, input.timeZone),
    ],
    // Last evening still shapes this morning's recovery sleep once midnight has passed.
    yesterdayExtraBusy: [
      ...calendarHardBlocks(events, yesterdayIso, input.timeZone),
      ...calendarTailBlocks(events, yesterdayIso, input.timeZone),
    ],
    dayBeforeExtraBusy: [
      ...calendarHardBlocks(events, dayBeforeIso, input.timeZone),
      ...calendarTailBlocks(events, dayBeforeIso, input.timeZone),
    ],
    // Tomorrow's morning: the tail of tonight's events plus anything that starts after midnight.
    tomorrowExtraBusy: [
      ...calendarHardBlocks(events, tomorrowIso, input.timeZone),
      ...calendarTailBlocks(events, tomorrowIso, input.timeZone),
    ],
    sunGate: storedSunGate(input.travelState),
  };
}
