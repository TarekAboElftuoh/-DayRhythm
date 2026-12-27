import {
  DEFAULT_LIFE_PROFILE,
  classifyScientificTaskEnergy,
  computeDailyRhythmPlan,
  computeFreeWindows,
} from '../../engines/lifeRhythmEngine';
import { prayersForDay } from '../../engines/rhythm/dayContext';
import { getActiveTimeZone, getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { sleepContextFor } from '../../app/sleepContext';
import type { GeminiScheduleGuardContext } from './guardTypes';

export function createGuardDayContext(context: GeminiScheduleGuardContext) {
  const profile = context.lifeProfile ?? DEFAULT_LIFE_PROFILE;
  const timeZone = context.timeZone ?? context.lifeProfile?.currentTimeZone ?? getActiveTimeZone();
  const todayIso = context.todayIso ?? getDateIsoInTimeZone(timeZone);
  const location = {
    id: 'active',
    nameAr: profile.currentCityName,
    nameEn: profile.currentCityName,
    lat: profile.currentLat,
    lng: profile.currentLng,
    tzOffsetHours: 2,
    timeZone,
  };

  function build(dateIso: string) {
    const isToday = dateIso === todayIso;
    const prayers = (isToday ? context.prayers : undefined)
      ?? prayersForDay(location, dateIso, timeZone, profile.adhanLeadMinutes);
    const todayWeekday = new Date(`${dateIso}T12:00:00Z`).getUTCDay();
    const plan = (isToday ? context.plan : undefined) ?? computeDailyRhythmPlan(profile, prayers, {
      ...sleepContextFor({
        location, todayIso: dateIso, timeZone, adhanLeadMinutes: profile.adhanLeadMinutes,
        calendarEvents: context.calendarEvents, travelState: context.travelState,
      }),
      todayWeekday,
      tomorrowWeekday: (todayWeekday + 1) % 7,
      todayIso: dateIso,
      timeZone,
    });

    // The occupied-block and free-window snapshots describe the current day.
    const occupiedBlocks = isToday ? context.occupiedBlocks ?? [] : [];
    const remainingWindows = isToday && context.freeWindows?.length
      ? context.freeWindows.map((window) => ({ ...window }))
      : computeFreeWindows({
          prayers, plan, profile, occupiedBlocks, todayIso: dateIso, timeZone, minGapMinutes: 15,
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
