import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { dayDawnMin } from './dawnGuard';
import { prayerPreBuffer } from '../prayer/prayerGuard';
import { resolvePrayerWindows } from '../prayer/prayerWindows';
import type { LockedInterval } from './timelineTypes';

const DAY = 1440;
type Night = Pick<DailyRhythmPlan, 'bedtimeMin' | 'wakeMin' | 'bedtimeAbsMin' | 'previousBedtimeAbsMin'>;

export const absoluteBedtime = (p: Night): number =>
  p.bedtimeAbsMin ?? (p.bedtimeMin < DAY && p.bedtimeMin <= p.wakeMin ? DAY + p.bedtimeMin : p.bedtimeMin);

export const morningSleepStart = (p: Night): number =>
  Math.max(0, (p.previousBedtimeAbsMin ?? absoluteBedtime(p)) - DAY);

/** Tonight's bedtime for today's planning: a bed after midnight ends the day at 24:00. */
export const dayBedtime = (p: Night): number => Math.min(DAY, absoluteBedtime(p));

/** Start of tonight's wind-down on today's axis. It is stored wrapped: 00:45 before a 01:30 bed belongs to tonight. */
export function dayWindDown(p: Night & Pick<DailyRhythmPlan, 'seasonalSleep'>): number {
  const stored = p.seasonalSleep?.windDownStartMin;
  if (stored === undefined) return Math.max(p.wakeMin, dayBedtime(p) - 55);
  return stored <= absoluteBedtime(p) - DAY ? DAY : stored;
}

/**
 * Bedtimes on today's axis, earliest first: last night's when it falls after midnight, then tonight's (1440+ = after
 * midnight). A skipped night (night shift, all-night event) puts bed on the wake-up minute and has no bedtime.
 */
export function bedtimesFrom(p: Night & Pick<DailyRhythmPlan, 'dayStartMin'>): number[] {
  const tonight = absoluteBedtime(p);
  const last = (p.previousBedtimeAbsMin ?? tonight) - DAY;
  return [
    ...(last >= 0 && last < (p.dayStartMin ?? p.wakeMin) ? [last] : []),
    ...(tonight >= DAY + p.wakeMin ? [] : [tonight]),
  ];
}

/** Last night, tonight and an estimate of tomorrow night as [bed, wake] on today's axis. Skipped nights are left out. */
export function nightsAround(p: DailyRhythmPlan): Array<[number, number]> {
  const tonight = absoluteBedtime(p);
  const wake = DAY + p.wakeMin;
  const nights: Array<[number, number]> = [
    [(p.previousBedtimeAbsMin ?? tonight) - DAY, dayDawnMin(p)], [tonight, wake], [tonight + DAY, wake + DAY],
  ];
  return nights.filter(([bed, up]) => up > bed && up - bed < 900);
}

/** Today's two sleep slices: this morning's tail and tonight's start. `plan.wakeMin` belongs to tomorrow. */
export interface SleepNight {
  morningStartMin: number;
  dawnMin: number;
  tonightMin: number;
  /** Daytime core sleep after a night shift, [start, end). */
  coreMin?: [number, number];
}

/** The long daytime sleep that replaces a lost night; a short rest or nap is not one. */
export const daytimeCoreOf = (
  p: Pick<DailyRhythmPlan, 'postFajrIsCore' | 'postFajrStartMin' | 'postFajrDurationMin'>
): [number, number] | undefined =>
  p.postFajrIsCore && typeof p.postFajrStartMin === 'number' && p.postFajrDurationMin
    ? [p.postFajrStartMin, p.postFajrStartMin + p.postFajrDurationMin]
    : undefined;

export const sleepNightOf = (p: DailyRhythmPlan): SleepNight => ({
  morningStartMin: morningSleepStart(p), dawnMin: dayDawnMin(p) % DAY, tonightMin: absoluteBedtime(p),
  coreMin: daytimeCoreOf(p),
});

export function civilMinute(iso: string, minute: number) {
  const days = Math.floor(minute / DAY);
  const date = new Date(Date.parse(iso + 'T12:00:00Z') + days * 86_400_000);
  const occurrenceIso = days && Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : iso;
  return { occurrenceIso, minute: minute - days * DAY };
}

/** Half-open interval on the evening axis, with each occupied civil-date slice. */
export function sleepHabitWindow(iso: string, bedAbs: number, gap: number, duration: number) {
  const endMin = bedAbs - gap;
  const startMin = endMin - duration;
  const start = civilMinute(iso, startMin);
  const slices = [];
  let cursor = startMin;
  do {
    const civil = civilMinute(iso, cursor);
    const length = Math.min(endMin - cursor, DAY - civil.minute);
    slices.push({ dateIso: civil.occurrenceIso, startMin: civil.minute, endMin: civil.minute + length });
    cursor += length;
  } while (cursor < endMin);
  return { startMin, endMin, ...start, slices };
}

/** Extend today's walls onto the evening axis. Tonight's late Isha stays on its actual date. */
export function overnightWalls(plan: DailyRhythmPlan, prayers: PrayerTimeItem[], profile: LifeProfile,
  weekday: number | undefined, today: LockedInterval[]): LockedInterval[] {
  const bed = absoluteBedtime(plan);
  if (bed < DAY) return today;
  const walls = [...today];
  const guard = prayerPreBuffer(profile);
  const appendPrayers = (items: PrayerTimeItem[], w: number | undefined, shift: number) => {
    for (const win of resolvePrayerWindows(items, profile, w)) {
      const startMin = Math.max(DAY, win.startMin - guard + shift);
      const endMin = win.endMin + shift;
      if (endMin > startMin && startMin <= bed) walls.push({
        kind: 'prayer', startMin, endMin, labelAr: win.prayer.nameAr, reasonAr: `يتعارض مع صلاة ${win.prayer.nameAr}`,
      });
    }
  };
  appendPrayers(prayers, weekday, 0);
  const next = plan.tomorrowPrayers ?? prayers;
  appendPrayers(next, weekday === undefined ? undefined : (weekday + 1) % 7, DAY);
  const wake = DAY + plan.wakeMin;
  if (wake > bed) walls.push({ kind: 'sleep', startMin: bed, endMin: wake, reasonAr: 'يتعارض مع النوم الليلي' });
  const fajr = next.find((p) => p.id === 'fajr');
  if (plan.isFastingTomorrow && fajr && plan.wakeMin < fajr.adhanMinutes) walls.push({
    kind: 'suhoor', startMin: wake, endMin: DAY + fajr.adhanMinutes, reasonAr: 'يتعارض مع وقت السحور',
  });
  return walls;
}
