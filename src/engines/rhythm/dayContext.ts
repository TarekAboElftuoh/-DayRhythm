/**
 * Any future date's real day for any location: prayers, fasting, sleep plan and sun sessions.
 * One builder for the Tomorrow card, the 365-day habit check and the annual tests.
 */
import type { DailyRhythmPlan, GeoLocation, LifeProfile, PrayerTimeItem, SunlightSettings, TravelState } from '../../types/dayrhythm';
import type { SpecialFastDecisions } from '../../utils/specialFastDecisions';
import { calculateEgyptianPrayerTimes, getSpecialFastDay, getTimeZoneUtcOffsetHours } from '../prayerEngine';
import { weekdayOfIso } from '../prayer/prayerWindows';
import { isTravelActiveOn } from '../schedule/travelPause';
import { computeDailySunlightSessions } from '../sunlightEngine';
import { localNoon } from '../prayer/localNoon';
import { calendarHardBlocks, calendarTailBlocks, type TimedEvent } from '../sunlight/calendarHardBlocks';
import { buildSunlightHardBlocks, recoverySleepBlocks } from '../sunlight/hardBlockShift';
import { gateSunSessions } from './anchorMatrix';
import { computeDailyRhythmPlan } from './dailyPlan';
import { sunGateFrom } from './sleepSolver/buildDayAnchors';

export interface DayContextInput {
  iso: string;
  location: GeoLocation;
  timeZone: string;
  profile: LifeProfile;
  specialFastDecisions?: SpecialFastDecisions;
  /** The day's sessions are computed here; today's weather and snooze never carry over. */
  sunSettings?: SunlightSettings;
  /** Paused categories apply only while the trip still covers the date. */
  travelState?: TravelState;
  /** Fixed calendar events of the date as [start, end] minutes. */
  eventBusy?: Array<[number, number]>;
  /** The same for the day before: a late evening moves this morning's recovery sleep. */
  yesterdayEventBusy?: Array<[number, number]>;
  /** Two days back: it still limits how far last night could move. */
  dayBeforeEventBusy?: Array<[number, number]>;
  /** The day after: an event past midnight moves this evening's bedtime. */
  tomorrowEventBusy?: Array<[number, number]>;
  /** Weather heat bonus (ml) carried into tomorrow's queued water alarms. */
  heatBonusMl?: number;
}

export const addDaysToIso = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The calendar inputs of `buildDayContext`: fixed events of the date and of the days on both sides. */
export function eventBusyAround(events: TimedEvent[], iso: string, timeZone: string) {
  const on = (days: number): Array<[number, number]> => {
    const date = addDaysToIso(iso, days);
    return [...calendarHardBlocks(events, date, timeZone), ...calendarTailBlocks(events, date, timeZone)];
  };
  return { eventBusy: on(0), yesterdayEventBusy: on(-1), dayBeforeEventBusy: on(-2), tomorrowEventBusy: on(1) };
}

/** The user's own city, as the screens use it when not travelling. */
export const profileLocationOf = (profile: LifeProfile): GeoLocation => ({
  id: 'profile_loc',
  nameAr: profile.currentCityName,
  nameEn: profile.currentCityName,
  lat: profile.currentLat,
  lng: profile.currentLng,
  tzOffsetHours: getTimeZoneUtcOffsetHours(profile.currentTimeZone),
  timeZone: profile.currentTimeZone,
});

/** Prayer times for `iso` anchored at local noon so DST transition days never shift by 60 min. */
export const prayersForDay = (
  location: GeoLocation, iso: string, timeZone: string | undefined, leadMinutes?: number,
): PrayerTimeItem[] => calculateEgyptianPrayerTimes(location, localNoon(iso, location.timeZone || timeZone), leadMinutes);

export function buildDayContext(input: DayContextInput) {
  const { iso, location, timeZone, profile, eventBusy = [] } = input;
  const decisions = input.specialFastDecisions ?? {};
  const dayAfterIso = addDaysToIso(iso, 1);
  const weekday = weekdayOfIso(iso) ?? 0;

  // Ramadan is automatic; other special fasts count only after the user said "yes" for that date.
  const specialFastAr = (d: string): string | null => {
    const found = getSpecialFastDay(d, timeZone);
    return found && (found.id === 'ramadan' || decisions[d] === 'fasting') ? found.nameAr : null;
  };

  const prayersOn = (days: number): PrayerTimeItem[] =>
    prayersForDay(location, addDaysToIso(iso, days), timeZone, profile.adhanLeadMinutes);
  const prayers = prayersOn(0);
  const paused = new Set(isTravelActiveOn(input.travelState, iso) ? input.travelState?.deferredCategories ?? [] : []);
  const plan: DailyRhythmPlan = computeDailyRhythmPlan(profile, prayers, {
    todayWeekday: weekday,
    tomorrowWeekday: weekdayOfIso(dayAfterIso) ?? (weekday + 1) % 7,
    todayIso: iso,
    tomorrowIso: dayAfterIso,
    timeZone,
    // Today's manual fasting toggle never carries over to another day.
    fastingOverride: decisions[iso] === 'normal' ? 'normal' : 'auto',
    fastingOverrideTomorrow: decisions[dayAfterIso] === 'normal' ? 'normal' : 'auto',
    specialFastTodayAr: specialFastAr(iso),
    specialFastTomorrowAr: specialFastAr(dayAfterIso),
    specialFastYesterdayAr: specialFastAr(addDaysToIso(iso, -1)),
    dayBeforePrayers: prayersOn(-2),
    yesterdayPrayers: prayersOn(-1),
    tomorrowPrayers: prayersOn(1),
    extraBusy: eventBusy,
    yesterdayExtraBusy: input.yesterdayEventBusy,
    dayBeforeExtraBusy: input.dayBeforeEventBusy,
    tomorrowExtraBusy: input.tomorrowEventBusy,
    ...(input.heatBonusMl ? { heatBonusMl: input.heatBonusMl } : {}),
    sunGate: paused.has('sunlight') ? undefined : sunGateFrom(input.sunSettings),
  });

  const sleep: [number, number] | null = plan.bedtimeMin === plan.wakeMin ? null : [plan.bedtimeMin, plan.wakeMin];
  const rawSun = input.sunSettings && computeDailySunlightSessions(prayers, null, input.sunSettings, 0,
    buildSunlightHardBlocks(prayers, profile, weekday, sleep, [...eventBusy, ...recoverySleepBlocks(plan)]), iso, location.lat);
  const sunSessions = rawSun && gateSunSessions(rawSun, {
    enabled: Boolean(input.sunSettings?.enabled),
    deferredByTravel: paused.has('sunlight'),
    quietDay: profile.lowEnergyDateKey === iso,
  });

  return { iso, weekday, prayers, plan, paused, sunSessions };
}

export type DayContext = ReturnType<typeof buildDayContext>;
