import { classifyScientificTaskEnergy, computeFreeWindows, DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { buildDayContext, eventBusyAround, profileLocationOf } from '../../engines/rhythm/dayContext';
import { getActiveTimeZone, getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { isTravelActiveOn } from '../../engines/schedule/travelPause';
import { readStoredSunlight } from '../../engines/sunlight/sunlightStore';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { loadSpecialFastDecisions } from '../../utils/specialFastDecisions';
import type { GeminiScheduleGuardContext } from './guardTypes';

export function createGuardDayContext(context: GeminiScheduleGuardContext) {
  const profile = context.lifeProfile ?? DEFAULT_LIFE_PROFILE;
  const { travelState } = context;
  const timeZone = context.timeZone ?? context.lifeProfile?.currentTimeZone ?? getActiveTimeZone();
  const todayIso = context.todayIso ?? getDateIsoInTimeZone(timeZone);

  function build(dateIso: string) {
    const isToday = dateIso === todayIso;
    // The same day the app shows: the trip's city while it lasts, home after it, and the user's fasting answers.
    const home = profileLocationOf(profile);
    const location = travelState && isTravelActiveOn(travelState, dateIso) ? travelState.location
      : travelState?.active ? home : { ...home, timeZone };
    const zone = location.timeZone || timeZone;
    const shown = isToday && context.plan && context.prayers ? { plan: context.plan, prayers: context.prayers } : buildDayContext({
      iso: dateIso, location, timeZone: zone, profile, travelState,
      specialFastDecisions: loadSpecialFastDecisions(),
      sunSettings: readStoredSunlight()?.settings ?? DEFAULT_SUNLIGHT_SETTINGS,
      ...eventBusyAround(context.calendarEvents ?? [], dateIso, zone),
    });
    const prayers = (isToday ? context.prayers : undefined) ?? shown.prayers;
    const plan = (isToday ? context.plan : undefined) ?? shown.plan;

    // The occupied-block and free-window snapshots describe the current day.
    const occupiedBlocks = isToday ? context.occupiedBlocks ?? [] : [];
    const remainingWindows = isToday && context.freeWindows?.length
      ? context.freeWindows.map((window) => ({ ...window }))
      : computeFreeWindows({
          prayers, plan, profile, occupiedBlocks, todayIso: dateIso, timeZone: zone, minGapMinutes: 15,
        });

    const deepWorkRanges: Array<[number, number]> = [];
    for (const block of occupiedBlocks) {
      if (block.deleted || block.isAllDay || block.isAnchor) continue;
      if (classifyScientificTaskEnergy(block.categoryAr) === 'deep_focus') {
        deepWorkRanges.push([block.startMin, block.startMin + Math.max(15, block.durationMin)]);
      }
    }
    return { prayers, plan, profile, remainingWindows, deepWorkRanges };
  }

  const days = new Map<string, ReturnType<typeof build>>();
  function forDate(dateIso = todayIso) {
    let day = days.get(dateIso);
    if (!day) {
      day = build(dateIso);
      days.set(dateIso, day);
    }
    return day;
  }
  return { timeZone, forDate };
}
