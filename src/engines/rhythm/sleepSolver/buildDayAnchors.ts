import type { LifeProfile, SunlightSettings } from '../../../types/rhythm/profile';
import type { PrayerTimeItem } from '../../../types/dayrhythm';
import { resolvePrayerWindows } from '../../prayer/prayerWindows';
import { workHoursFor, workSpansFor } from '../workSpans';
import type { DayAnchors, Span } from './solverTypes';
import { offsetAt } from './elapsedTime';

/** Which sun sessions the day has to leave room for. */
export interface SunGate {
  morningMin: number | null;
  noon: boolean;
}

/** Worst-case noon session (its safety ceiling). */
const NOON_SUN_RESERVE_MIN = 30;

export function sunGateFrom(settings: SunlightSettings | undefined): SunGate | undefined {
  if (!settings?.enabled) return undefined;
  const { morning, noon } = settings.sessions;
  // Auto morning light is 12 min, 14 under partial cloud.
  const minutes = morning.autoDuration ? 14 : Math.min(20, Math.max(5, Math.round(morning.customMinutes)));
  return { morningMin: morning.enabled ? minutes : null, noon: noon.enabled };
}

export interface BuildDayAnchorsInput {
  prayers: PrayerTimeItem[];
  profile: LifeProfile;
  /** Calendar date and zone for elapsed-time calculations. */
  dateIso?: string;
  timeZone?: string;
  weekday?: number;
  isFasting: boolean;
  isRamadan: boolean;
  sunGate?: SunGate;
  /** Fixed calendar events of the day as inclusive [start, end] minutes. */
  extraBusy?: Array<[number, number]>;
}

function utcOffsetMin(dateIso: string | undefined, timeZone: string): number {
  if (!dateIso) return 0;
  const date = new Date(`${dateIso}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? 0 : offsetAt(date.getTime(), timeZone);
}

export function buildDayAnchors(input: BuildDayAnchorsInput): DayAnchors {
  const { prayers, profile, weekday, sunGate } = input;
  const timeZone = input.timeZone || profile.currentTimeZone;
  const at = (id: string, fallback: number) => prayers.find((p) => p.id === id)?.adhanMinutes ?? fallback;
  const windows = resolvePrayerWindows(prayers, profile, weekday);
  const endOf = (id: string, adhan: number) => adhan + (windows.find((w) => w.prayer.id === id)?.durationMin ?? 20);

  const fajrMin = at('fajr', 285);
  const sunriseMin = at('sunrise', 375);
  const dhuhrMin = at('dhuhr', 720);
  const dhuhrEndMin = endOf('dhuhr', dhuhrMin);
  const isha = at('isha', 1140);
  const ishaMin = isha < 720 ? isha + 1440 : isha;

  const hours = weekday === undefined ? null : workHoursFor(profile);
  const isWorkDay = hours !== null && profile.workDays.includes(weekday!);
  const workBusy: Span[] = workSpansFor(profile, weekday);

  const morningSunEndMin = sunGate?.morningMin ? sunriseMin + 15 + sunGate.morningMin : null;
  const sunBusy: Span[] = [];
  if (morningSunEndMin !== null) sunBusy.push([sunriseMin + 15, morningSunEndMin]);
  // The sun engine treats the prayer window as inclusive: the session starts a minute after it.
  if (sunGate?.noon) sunBusy.push([dhuhrEndMin + 1, dhuhrEndMin + 1 + NOON_SUN_RESERVE_MIN]);

  return {
    fajrMin,
    fajrEndMin: endOf('fajr', fajrMin),
    sunriseMin,
    dhuhrMin,
    dhuhrEndMin,
    asrMin: at('asr', 900),
    maghribMin: at('maghrib', 1050),
    ishaMin,
    ishaEndMin: ishaMin + (endOf('isha', isha) - isha),
    dateIso: input.dateIso,
    timeZone,
    utcOffsetMin: utcOffsetMin(input.dateIso, timeZone),
    isFasting: input.isFasting,
    isRamadan: input.isRamadan,
    isWorkDay,
    overnightShift: Boolean(hours?.overnight),
    workEndMin: isWorkDay ? hours.end : 0,
    prayerBusy: windows.map((w): Span => [w.prayer.adhanMinutes, w.prayer.adhanMinutes + w.durationMin]),
    workBusy,
    eventBusy: (input.extraBusy ?? []).map(([s, e]): Span => [s, e + 1]),
    sunBusy,
    morningSunEndMin,
  };
}

export interface PlanAnchorsInput {
  profile: LifeProfile;
  prayers: PrayerTimeItem[];
  /** Neighbor days' prayers; today's stand in when absent. */
  yesterdayPrayers?: PrayerTimeItem[];
  dayBeforePrayers?: PrayerTimeItem[];
  tomorrowPrayers?: PrayerTimeItem[];
  todayWeekday: number;
  tomorrowWeekday: number;
  todayIso?: string;
  tomorrowIso?: string;
  timeZone?: string;
  sunGate?: SunGate;
  /** Today's fixed calendar events. */
  extraBusy?: Array<[number, number]>;
  yesterdayExtraBusy?: Array<[number, number]>;
  dayBeforeExtraBusy?: Array<[number, number]>;
  /** Tomorrow's early events, including the tail of tonight's cross-midnight ones. */
  tomorrowExtraBusy?: Array<[number, number]>;
  isFastingToday: boolean;
  isFastingTomorrow: boolean;
  isRamadanToday: boolean;
  isRamadanTomorrow: boolean;
  isFastingYesterday?: boolean;
  isRamadanYesterday?: boolean;
}

/** The two days before, today and tomorrow. Without a neighbor's prayers its date is today's, so no DST shift. */
export function buildPlanAnchors(p: PlanAnchorsInput) {
  const { profile, prayers, todayIso, timeZone, sunGate } = p;
  const shared = { profile, timeZone, sunGate };
  const daysBack = (days: number) => p.yesterdayPrayers && todayIso
    ? new Date(Date.parse(`${todayIso}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10)
    : todayIso;
  return {
    // Only shapes last night's continuity limit, so its own fasting never matters.
    dayBefore: buildDayAnchors({
      ...shared, prayers: p.dayBeforePrayers ?? p.yesterdayPrayers ?? prayers, dateIso: daysBack(2),
      weekday: (p.todayWeekday + 5) % 7, isFasting: false, isRamadan: false,
      extraBusy: p.dayBeforeExtraBusy,
    }),
    yesterday: buildDayAnchors({
      ...shared, prayers: p.yesterdayPrayers ?? prayers, dateIso: daysBack(1),
      weekday: (p.todayWeekday + 6) % 7, isFasting: p.isFastingYesterday ?? false, isRamadan: p.isRamadanYesterday ?? false,
      extraBusy: p.yesterdayExtraBusy,
    }),
    today: buildDayAnchors({
      ...shared, prayers, dateIso: todayIso, weekday: p.todayWeekday,
      isFasting: p.isFastingToday, isRamadan: p.isRamadanToday, extraBusy: p.extraBusy,
    }),
    tomorrow: buildDayAnchors({
      ...shared, prayers: p.tomorrowPrayers ?? prayers, dateIso: p.tomorrowPrayers ? p.tomorrowIso : todayIso,
      weekday: p.tomorrowWeekday, isFasting: p.isFastingTomorrow, isRamadan: p.isRamadanTomorrow,
      extraBusy: p.tomorrowExtraBusy,
    }),
  };
}
