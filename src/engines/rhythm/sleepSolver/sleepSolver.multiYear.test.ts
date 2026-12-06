import { describe, it, expect } from 'vitest';
import { DEFAULT_SUNLIGHT_SETTINGS, type GeoLocation, type LifeProfile, type PrayerTimeItem } from '../../../types/dayrhythm';
import { buildSunlightHardBlocks } from '../../sunlight/hardBlockShift';
import { computeDailySunlightSessions } from '../../sunlightEngine';
import { calculateEgyptianPrayerTimes, getSpecialFastDay } from '../../prayerEngine';
import { PRAYER_DURATION_RANGES, weekdayOfIso } from '../../prayer/prayerWindows';
import { DEFAULT_LIFE_PROFILE, wrap1440 } from '../constants';
import { buildDayAnchors, type SunGate } from './buildDayAnchors';
import { utcMsToWall, wallToUtcMs } from './elapsedTime';
import { DEFAULT_SLEEP_RULES, type DayAnchors, type SleepBlock, type SleepRules, type Span } from './solverTypes';
import { solveNight, solveSleepDay } from './solveSleepDay';

const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation =>
  ({ id, nameAr: id, nameEn: id, lat, lng, tzOffsetHours: 0, timeZone });
const SHERBIN = city('sherbin', 31.19, 31.52, 'Africa/Cairo');
const CITIES = [
  SHERBIN,
  city('cairo', 30.0444, 31.2357, 'Africa/Cairo'),
  city('london', 51.5074, -0.1278, 'Europe/London'),
  city('berlin', 52.52, 13.405, 'Europe/Berlin'),
];
const durations = (edge: 'min' | 'max') =>
  Object.fromEntries(Object.entries(PRAYER_DURATION_RANGES).map(([k, r]) => [k, r[edge]])) as unknown as NonNullable<LifeProfile['prayerDurations']>;
const profileWith = (edge: 'min' | 'max'): LifeProfile =>
  ({ ...DEFAULT_LIFE_PROFILE, prayerDurations: durations(edge), workEnabled: true, workDays: [0, 1, 2, 3, 4] });

const GATE: SunGate = { morningMin: 14, noon: true };
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const nextIso = (iso: string, days = 1) => isoOf(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000);
const prayersOf = (loc: GeoLocation, iso: string) => calculateEgyptianPrayerTimes(loc, new Date(`${iso}T12:00:00Z`));

interface DayOpts { loc?: GeoLocation; profile?: LifeProfile; sunGate?: SunGate; ramadan?: boolean; prayers?: PrayerTimeItem[] }
function anchors(iso: string, o: DayOpts = {}): DayAnchors {
  const loc = o.loc ?? SHERBIN;
  const ramadan = o.ramadan ?? getSpecialFastDay(iso, loc.timeZone)?.id === 'ramadan';
  return buildDayAnchors({
    prayers: o.prayers ?? prayersOf(loc, iso), profile: o.profile ?? profileWith('min'), dateIso: iso, timeZone: loc.timeZone,
    weekday: weekdayOfIso(iso), isFasting: ramadan, isRamadan: ramadan, sunGate: o.sunGate,
  });
}

const clashes = (b: SleepBlock, spans: Span[]) =>
  spans.filter(([s, e]) => b.startMin < e + 5 && b.startMin + b.durationMin > s - 5);
const rules = (patch: Partial<SleepRules> = {}): SleepRules => ({ ...DEFAULT_SLEEP_RULES, ...patch });

function collisions(eve: DayAnchors, day: DayAnchors, r: SleepRules): string[] {
  const { night, nap, rest } = solveSleepDay(eve, day, r);
  const out: string[] = [];
  if (nap) {
    const busy = [...day.prayerBusy, ...day.sunBusy, ...day.eventBusy, ...(r.workDayNapPolicy === 'after_work' ? day.workBusy : [])];
    if (clashes(nap, busy).length) out.push(`nap ${nap.startMin}+${nap.durationMin}`);
    if (nap.startMin + nap.durationMin > day.maghribMin - 45) out.push('nap near maghrib');
  }
  if (rest) {
    if (clashes(rest, [...day.prayerBusy, ...day.sunBusy, ...day.eventBusy, ...day.workBusy]).length) out.push(`rest ${rest.startMin}`);
    if (rest.startMin < day.fajrEndMin + 5) out.push('rest inside fajr');
    if (nap && rest.startMin + rest.durationMin + 5 > nap.startMin) out.push('rest hits nap');
  }
  if (night.availableNightMin > 0) {
    const bedAbs = night.bedtimeMin < 720 ? night.bedtimeMin + 1440 : night.bedtimeMin;
    if (bedAbs < eve.ishaEndMin + 5) out.push(`bed ${night.bedtimeMin} inside isha`);
    // Real elapsed sleep, DST included.
    const elapsed = day.fajrMin + 1440 - (day.isFasting ? r.fastingWakeLeadMin : 15) - night.dstShiftMin - bedAbs;
    if (elapsed !== night.nightSleepMin && night.availableNightMin >= r.targetSleepMin) out.push(`night ${elapsed}`);
    if (elapsed < night.nightSleepMin) out.push('night overstated');
  }
  return out;
}

describe('sleep solver 2026–2030', () => {
  it('resolves Cairo skipped and repeated wall minutes', () => {
    const zone = 'Africa/Cairo';
    const spring = wallToUtcMs('2026-04-23', 1440 + 15, zone);
    expect(utcMsToWall(spring, zone)).toEqual({ dateIso: '2026-04-24', wallMin: 75 });
    const fall = wallToUtcMs('2026-10-29', 23 * 60 + 15, zone);
    expect(new Date(fall).toISOString()).toBe('2026-10-29T20:15:00.000Z');
  });

  it.each(CITIES)('never collides in $id, shortest and longest prayer windows', (loc) => {
    const edges = [profileWith('min'), profileWith('max')];
    const bad: string[] = [];
    let prev = '2025-12-31';
    let prayersPrev = prayersOf(loc, prev);
    while (prev < '2030-12-31') {
      const iso = nextIso(prev);
      const prayers = prayersOf(loc, iso);
      edges.forEach((profile, i) => {
        // June stands in for the summer Ramadan that 2026–2030 never has.
        const ramadan = iso.slice(5, 7) === '06' ? true : undefined;
        const eve = anchors(prev, { loc, profile, prayers: prayersPrev, sunGate: GATE, ramadan });
        const day = anchors(iso, { loc, profile, prayers, sunGate: i ? GATE : undefined, ramadan });
        const r = rules({ workDayNapPolicy: i ? 'after_work' : 'nap_25', sunnahNapMin: i ? 20 : 0 });
        for (const c of collisions(eve, day, r)) bad.push(`${iso} ${i ? 'max' : 'min'}: ${c}`);
      });
      prev = iso;
      prayersPrev = prayers;
    }
    expect(bad.slice(0, 10)).toEqual([]);
  }, 120_000);

  it('keeps the target in real minutes across the 2026-10-29 DST end eve', () => {
    const night = solveNight(anchors('2026-10-29'), anchors('2026-10-30'), rules());
    expect(night.dstShiftMin).toBe(-60);
    expect(night.nightSleepMin).toBe(450);
    expect(wrap1440(night.wakeMin - night.bedtimeMin)).toBe(450 - 60);
  });

  it('does not count the Cairo fall-back hour after an Isha at 00:15', () => {
    const iso = '2026-10-29';
    const prayers = prayersOf(SHERBIN, iso).map((prayer) =>
      prayer.id === 'isha' ? { ...prayer, adhanMinutes: 15 } : prayer
    );
    const eve = anchors(iso, { prayers });
    const morning = anchors(nextIso(iso));
    const night = solveNight(eve, morning, rules());
    expect(night.bedAbsMin).toBe(1440 + 45);
    expect(night.dstShiftMin).toBe(0);
    expect(night.nightSleepMin).toBe(morning.fajrMin - 15 - 45);
  });

  it('naps after Jumuah + 30 min of noon sun + 5 on a short-night Friday', () => {
    const day = anchors('2027-06-18', { ramadan: true, sunGate: GATE });
    const { nap } = solveSleepDay(anchors('2027-06-17', { ramadan: true }), day, rules());
    expect(weekdayOfIso('2027-06-18')).toBe(5);
    expect(nap).toEqual({ startMin: day.dhuhrMin + PRAYER_DURATION_RANGES.jumuah.min + 1 + 30 + 5, durationMin: 90 });
  });

  it('leaves the real 30-minute noon sun session 5 minutes before the nap', () => {
    const iso = '2027-01-15';
    const profile = { ...profileWith('min'), sunnahNapMin: 20 };
    const day = anchors(iso, { profile, sunGate: GATE });
    const { nap } = solveSleepDay(anchors(nextIso(iso, -1)), day, rules({ sunnahNapMin: 20 }));
    const prayers = prayersOf(SHERBIN, iso);
    const blocks = buildSunlightHardBlocks(prayers, profile, 5, null, [[nap!.startMin, nap!.startMin + nap!.durationMin - 1]]);
    const noon = computeDailySunlightSessions(prayers, null, { ...DEFAULT_SUNLIGHT_SETTINGS, skinTone: 'dark', exposureMode: 'face_hands' }, 0, blocks, iso)
      .find((x) => x.id === 'noon')!;
    expect(noon.durationMinutes).toBe(30);
    expect(nap!.startMin - noon.endMinutes).toBeGreaterThanOrEqual(5);
  });

  it('rests only after the Fajr window ends on a Thursday, or after the morning sun', () => {
    const eve = anchors('2027-06-16', { ramadan: true });
    const day = anchors('2027-06-17', { ramadan: true });
    expect(weekdayOfIso('2027-06-17')).toBe(4);
    const { rest } = solveSleepDay(eve, day, rules());
    expect(rest!.startMin).toBe(day.fajrEndMin + 5);
    expect(rest!.startMin + rest!.durationMin).toBeLessThanOrEqual(day.sunriseMin);
    const gated = anchors('2027-06-17', { ramadan: true, sunGate: GATE });
    expect(solveSleepDay(eve, gated, rules()).rest!.startMin).toBe(gated.sunriseMin + 15 + 14 + 5);
  });

  it('adds Taraweeh on a fast eve and not on the Eid eve', () => {
    let eid = '2026-03-15';
    while (getSpecialFastDay(eid, SHERBIN.timeZone)?.id === 'ramadan') eid = nextIso(eid);
    const bedDelay = (morning: string) => {
      const eve = anchors(nextIso(morning, -1));
      return solveNight(eve, anchors(morning), rules()).earliestBedtimeMin - eve.ishaMin;
    };
    expect(bedDelay(nextIso(eid, -1))).toBe(90);
    expect(bedDelay(eid)).toBe(30);
  });

  it('applies the work-day nap policy', () => {
    const eve = anchors('2027-06-16', { ramadan: true });
    const day = anchors('2027-06-17', { ramadan: true });
    expect(day.isWorkDay).toBe(true);
    const nap = (workDayNapPolicy: SleepRules['workDayNapPolicy']) => solveSleepDay(eve, day, rules({ workDayNapPolicy })).nap;
    expect(nap('nap_25')).toMatchObject({ durationMin: 25 });
    expect(nap('nap_25')!.startMin).toBeLessThan(day.workEndMin);
    expect(nap('skip')).toBeNull();
    expect(nap('after_work')!.startMin).toBeGreaterThanOrEqual(day.workEndMin + 5);
  });

  it('forgives a shortfall of 20 minutes and treats a post-midnight Isha as tonight', () => {
    const at = (isha: number, fajr: number) =>
      anchors('2027-01-10', {
        prayers: prayersOf(SHERBIN, '2027-01-10').map((p) =>
          p.id === 'isha' ? { ...p, adhanMinutes: isha } : p.id === 'fajr' ? { ...p, adhanMinutes: fajr } : p),
      });
    const late = solveNight(at(15, 460), at(15, 460), rules());
    expect(late.bedtimeMin).toBe(45);
    expect(late.availableNightMin).toBe(460 - 15 - 45);
    // Isha 20:00, wake 03:40 -> 430 min available, 20 short of 450.
    expect(solveNight(at(1200, 235), at(1200, 235), rules()).mode).toBe('long_night');
    expect(solveNight(at(1200, 234), at(1200, 234), rules()).mode).toBe('medium_night');
  });
});
