import { type GeoLocation, type LifeProfile, type PrayerTimeItem } from '../../../types/dayrhythm';
import { calculateEgyptianPrayerTimes, getSpecialFastDay } from '../../prayerEngine';
import { PRAYER_DURATION_RANGES, weekdayOfIso } from '../../prayer/prayerWindows';
import { DEFAULT_LIFE_PROFILE, wrap1440 } from '../constants';
import { buildDayAnchors, type SunGate } from './buildDayAnchors';
import { DEFAULT_SLEEP_RULES, type DayAnchors, type SleepBlock, type SleepRules, type Span } from './solverTypes';
import { solveNight, solveSleepDay } from './solveSleepDay';


export const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation =>
  ({ id, nameAr: id, nameEn: id, lat, lng, tzOffsetHours: 0, timeZone });
export const SHERBIN = city('sherbin', 31.19, 31.52, 'Africa/Cairo');
export const CITIES = [
  SHERBIN,
  city('cairo', 30.0444, 31.2357, 'Africa/Cairo'),
  city('london', 51.5074, -0.1278, 'Europe/London'),
  city('berlin', 52.52, 13.405, 'Europe/Berlin'),
];
export const durations = (edge: 'min' | 'max') =>
  Object.fromEntries(Object.entries(PRAYER_DURATION_RANGES).map(([k, r]) => [k, r[edge]])) as unknown as NonNullable<LifeProfile['prayerDurations']>;
export const profileWith = (edge: 'min' | 'max'): LifeProfile =>
  ({ ...DEFAULT_LIFE_PROFILE, prayerDurations: durations(edge), workEnabled: true, workDays: [0, 1, 2, 3, 4] });

export const GATE: SunGate = { morningMin: 14, noon: true };
export const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const nextIso = (iso: string, days = 1) => isoOf(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000);
export const prayersOf = (loc: GeoLocation, iso: string) => calculateEgyptianPrayerTimes(loc, new Date(`${iso}T12:00:00Z`));

export interface DayOpts { loc?: GeoLocation; profile?: LifeProfile; sunGate?: SunGate; ramadan?: boolean; prayers?: PrayerTimeItem[] }
export function anchors(iso: string, o: DayOpts = {}): DayAnchors {
  const loc = o.loc ?? SHERBIN;
  const ramadan = o.ramadan ?? getSpecialFastDay(iso, loc.timeZone)?.id === 'ramadan';
  return buildDayAnchors({
    prayers: o.prayers ?? prayersOf(loc, iso), profile: o.profile ?? profileWith('min'), dateIso: iso, timeZone: loc.timeZone,
    weekday: weekdayOfIso(iso), isFasting: ramadan, isRamadan: ramadan, sunGate: o.sunGate,
  });
}

export const clashes = (b: SleepBlock, spans: Span[]) =>
  spans.filter(([s, e]) => b.startMin < e + 5 && b.startMin + b.durationMin > s - 5);
export const rules = (patch: Partial<SleepRules> = {}): SleepRules => ({ ...DEFAULT_SLEEP_RULES, ...patch });

export function collisions(eve: DayAnchors, day: DayAnchors, r: SleepRules): string[] {
  const { night, nap, rest } = solveSleepDay(eve, day, r);
  const out: string[] = [];
  if (nap) {
    const busy = [...day.prayerBusy, ...day.sunBusy, ...day.eventBusy, ...(r.workDayNapPolicy === 'after_work' ? day.workBusy : [])];
    if (clashes(nap, busy).length) out.push(`nap ${nap.startMin}+${nap.durationMin}`);
    const nextBed = solveNight(day, day, r).bedAbsMin;
    if (nap.startMin + nap.durationMin > Math.min(day.asrMin - 15, day.maghribMin - 45, day.dhuhrMin + 240, nextBed - 360)) {
      out.push('nap past cutoff');
    }
  }
  if (rest) {
    const busy = [...day.prayerBusy, ...day.eventBusy, ...day.workBusy, ...(rest.isCore ? [] : day.sunBusy)];
    if (clashes(rest, busy).length) out.push(`rest ${rest.startMin}`);
    if (rest.startMin < day.fajrEndMin + 20) out.push('rest inside fajr');
    if (nap && clashes(rest, [[nap.startMin, nap.startMin + nap.durationMin]]).length) out.push('rest hits nap');
  }
  if (night.durationMin > 0) {
    if (night.bedAbsMin < eve.ishaEndMin + 5) out.push(`bed ${night.bedtimeMin} inside isha`);
    // Real elapsed sleep, DST included.
    const wallSpan = wrap1440(night.wakeMin - night.bedtimeMin);
    if (wallSpan - night.dstShiftMin !== night.durationMin) out.push(`night ${wallSpan}`);
    if (night.durationMin - 15 !== night.sleepMin) out.push('night credit excludes latency');
  }
  return out;
}
