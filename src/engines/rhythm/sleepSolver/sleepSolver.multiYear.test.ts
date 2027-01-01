import { describe, it, expect } from 'vitest';
import { DEFAULT_SUNLIGHT_SETTINGS, type GeoLocation, type LifeProfile, type PrayerTimeItem } from '../../../types/dayrhythm';
import { buildSunlightHardBlocks } from '../../sunlight/hardBlockShift';
import { computeDailySunlightSessions } from '../../sunlightEngine';
import { calculateEgyptianPrayerTimes, getSpecialFastDay } from '../../prayerEngine';
import { PRAYER_DURATION_RANGES, weekdayOfIso } from '../../prayer/prayerWindows';
import { DEFAULT_LIFE_PROFILE, wrap1440 } from '../constants';
import { computeDailyRhythmPlan } from '../dailyPlan';
import { fastingWakeLeadMin } from '../seasonalSleep';
import { buildDayAnchors, buildPlanAnchors, type SunGate } from './buildDayAnchors';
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
    expect(wrap1440(night.wakeMin - night.bedtimeMin)).toBe(450 + 15 - 60);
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
    expect(night.nightSleepMin).toBe(morning.fajrMin - 15 - 45 - 15);
  });

  it('naps after Jumuah + 30 min of noon sun + 5 on a short-night Friday', () => {
    const day = anchors('2027-06-18', { ramadan: false, sunGate: GATE });
    const { nap } = solveSleepDay(anchors('2027-06-17', { ramadan: false }), day, rules());
    expect(weekdayOfIso('2027-06-18')).toBe(5);
    expect(nap).toEqual({ startMin: day.dhuhrMin + PRAYER_DURATION_RANGES.jumuah.min + 1 + 30 + 5, durationMin: 95, sleepMin: 90 });
  });

  it('leaves the real 30-minute noon sun session 5 minutes before the nap', () => {
    const iso = '2027-01-15';
    const profile = { ...profileWith('min'), sunnahNapMin: 20 };
    const day = anchors(iso, { profile, sunGate: GATE });
    const { nap } = solveSleepDay(anchors(nextIso(iso, -1)), day, rules({ sleepStrategy: 'anchor_early_bed', sunnahNapMin: 20 }));
    const prayers = prayersOf(SHERBIN, iso);
    const blocks = buildSunlightHardBlocks(prayers, profile, 5, null, [[nap!.startMin, nap!.startMin + nap!.durationMin - 1]]);
    const noon = computeDailySunlightSessions(prayers, null, { ...DEFAULT_SUNLIGHT_SETTINGS, skinTone: 'dark', exposureMode: 'face_hands' }, 0, blocks, iso)
      .find((x) => x.id === 'noon')!;
    expect(noon.durationMinutes).toBe(30);
    expect(nap!.startMin - noon.endMinutes).toBeGreaterThanOrEqual(5);
  });

  it('rests only after the Fajr window ends on a Thursday, or after the morning sun', () => {
    const eve = anchors('2027-06-16', { ramadan: false });
    const day = anchors('2027-06-17', { ramadan: false });
    expect(weekdayOfIso('2027-06-17')).toBe(4);
    const skip = rules({ workDayNapPolicy: 'skip' });
    const { rest } = solveSleepDay(eve, day, skip);
    expect(rest!.startMin).toBe(day.fajrEndMin + 20);
    expect(rest!.startMin + rest!.durationMin).toBeLessThanOrEqual(day.sunriseMin - 10);
    const gated = anchors('2027-06-17', { ramadan: false, sunGate: GATE });
    expect(solveSleepDay(eve, gated, skip).rest!.startMin).toBe(gated.sunriseMin + 15 + 14 + 5);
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
    const nap = (workDayNapPolicy: SleepRules['workDayNapPolicy']) => solveSleepDay(eve, day, rules({ workDayNapPolicy, coreFloorMin: 0 })).nap; // naps only, no core
    expect(nap('nap_25')).toMatchObject({ durationMin: 30, sleepMin: 25 });
    expect(nap('nap_25')!.startMin).toBeLessThan(day.workEndMin);
    expect(nap('skip')).toBeNull();
    expect(nap('after_work')).toBeNull();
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
    // Isha 20:00, wake 03:55 -> 445 min in bed, 430 min asleep.
    expect(solveNight(at(1200, 250), at(1200, 250), rules()).mode).toBe('long_night');
    expect(solveNight(at(1200, 249), at(1200, 249), rules()).mode).toBe('medium_night');
  });

  it('places rest on the first medium Ramadan night in Sherbin with naps skipped', () => {
    const candidates = Array.from({ length: 30 }, (_, i) => nextIso('2026-02-18', i));
    const result = candidates.filter((iso) => getSpecialFastDay(iso, SHERBIN.timeZone)?.id === 'ramadan')
      .map((iso) => solveSleepDay(anchors(nextIso(iso, -1)), anchors(iso, { sunGate: GATE }), rules({ workDayNapPolicy: 'skip' })))
      .find((plan) => plan.night.mode === 'medium_night');
    expect(result).toBeDefined();
    expect(result?.nap).toBeNull();
    expect(result?.rest).not.toBeNull();
    expect((result?.night.deficitMin ?? Infinity) - (result?.rest?.sleepMin ?? 0)).toBeLessThan(20);
  });

  it('enforces a continuous core floor and solar nap cutoff at the Berlin solstice', () => {
    const loc = city('berlin', 52.52, 13.405, 'Europe/Berlin');
    const day = anchors('2027-06-21', { loc, sunGate: GATE });
    const { night, rest, nap, coreFeasible, coreShortfallMin, conflictWarningAr } =
      solveSleepDay(anchors('2027-06-20', { loc }), day, rules());
    if (coreFeasible) {
      expect(night.sleepMin + (rest?.isCore ? rest.sleepMin : 0)).toBeGreaterThanOrEqual(270); // the core is capped to the need
    } else {
      expect(coreShortfallMin).toBeGreaterThan(0);
      expect(conflictWarningAr).toBeTruthy();
    }
    if (nap) {
      expect(nap.startMin + nap.durationMin).toBeLessThanOrEqual(
        Math.min(day.asrMin - 15, day.maghribMin - 45, day.dhuhrMin + 240, solveNight(day, day, rules()).bedAbsMin - 360)
      );
    }
  });

  it('places continuous daytime core sleep after 22:00–06:00 shifts all week', () => {
    const profile = { ...profileWith('min'), workStart24: '22:00', workEnd24: '06:00', workDays: [0, 1, 2, 3, 4, 5, 6] };
    for (let i = 0; i < 7; i++) {
      const iso = nextIso('2027-01-10', i);
      const day = anchors(iso, { profile });
      const { night, rest, coreFeasible } = solveSleepDay(anchors(nextIso(iso, -1), { profile }), day, rules());
      expect(night.sleepMin).toBe(0);
      expect(coreFeasible).toBe(true);
      expect(rest?.isCore).toBe(true);
      if (!rest) throw new Error(`Missing daytime core on ${iso}`);
      expect(rest.startMin).toBeGreaterThanOrEqual(390);
      expect(rest.sleepMin).toBeGreaterThanOrEqual(270);
      expect(clashes(rest, [...day.workBusy, ...day.prayerBusy])).toEqual([]);
    }
    const sundayOnly = { ...profile, workDays: [0] };
    const sunday = anchors('2027-01-10', { profile: sundayOnly });
    const monday = anchors('2027-01-11', { profile: sundayOnly });
    expect(sunday.workBusy).toEqual([[1320, 1440]]);
    expect(monday.isWorkDay).toBe(false);
    expect(monday.workBusy).toEqual([[0, 360]]);
  });

  it('gives continuous core sleep priority over optional sun and reports an unresolvable conflict', () => {
    const eve = anchors('2027-01-09');
    const day = anchors('2027-01-10', { profile: { ...profileWith('min'), workEnabled: false } });
    const busy: Span[] = [[0, 360], [720, 1440]];
    const withSun = { ...day, eventBusy: busy, sunBusy: [[500, 530]] satisfies Span[] };
    const allowed = solveSleepDay(eve, withSun, rules());
    expect(allowed.rest).toMatchObject({ isCore: true, sleepMin: 270 });
    expect(allowed.coreFeasible).toBe(true);
    const blocked = solveSleepDay(eve, { ...day, eventBusy: [[0, 1440]] }, rules());
    expect(blocked).toMatchObject({ rest: null, coreFeasible: false, coreShortfallMin: 270 });
    expect(blocked.conflictWarningAr).toBeTruthy();
  });

  it('uses three distinct Cairo bedtimes and preserves prayer inputs through daily planning', () => {
    const loc = city('cairo', 30.0444, 31.2357, 'Africa/Cairo');
    const iso = '2027-01-10';
    const prayers = prayersOf(loc, iso);
    const profile = { ...profileWith('min'), workEnabled: false, sunnahNapMin: 25 };
    const snapshot = structuredClone({ prayers, profile });
    const strategies: LifeProfile['sleepStrategy'][] = ['anchor_early_bed', 'night_only_strict', 'biphasic_qailulah'];
    const plans = strategies.map((sleepStrategy) => computeDailyRhythmPlan({ ...profile, sleepStrategy }, prayers, {
      todayIso: iso, tomorrowIso: nextIso(iso), todayWeekday: 0, tomorrowWeekday: 1, fastingOverride: 'normal',
      yesterdayPrayers: prayersOf(loc, nextIso(iso, -1)), tomorrowPrayers: prayersOf(loc, nextIso(iso)),
    }));
    expect(new Set(plans.map((plan) => plan.bedtimeMin)).size).toBe(3);
    expect(plans[0].bedtimeMin).toBeLessThan(plans[1].bedtimeMin);
    expect(wrap1440(plans[2].bedtimeMin - plans[1].bedtimeMin)).toBe(25);
    expect(plans.map((plan) => plan.qailulahSleepMin)).toEqual([25, 25, 25]); // the Sunnah nap works under every strategy
    expect({ prayers, profile }).toEqual(snapshot);
  });

  it('caps bedtime advances relative to Fajr across the Cairo spring transition', () => {
    const eve = anchors('2026-04-23', { ramadan: false });
    const day = anchors('2026-04-24', { ramadan: false });
    const previous = solveNight(anchors('2026-04-22', { ramadan: false }), eve, rules({ targetSleepMin: 360 }));
    const night = solveNight(eve, day, rules(), 0, previous);
    expect(night.dstShiftMin).toBe(60);
    expect(night.bedLeadBeforeFajrMin - previous.bedLeadBeforeFajrMin).toBe(30);
    expect(night.sleepMin).toBe(390);
  });

  it('applies the 25-minute Suhoor lead floor', () => {
    expect([fastingWakeLeadMin(10), fastingWakeLeadMin(), fastingWakeLeadMin(60)]).toEqual([25, 45, 60]);
  });

  it('includes yesterday and morning calendar events with a 30-minute buffer', () => {
    const anchors = buildPlanAnchors({
      profile: DEFAULT_LIFE_PROFILE, prayers: prayersOf(SHERBIN, '2027-01-10'), todayWeekday: 0, tomorrowWeekday: 1,
      yesterdayExtraBusy: [[1300, 1400]], extraBusy: [[60, 90]], isFastingToday: false, isFastingTomorrow: false,
      isRamadanToday: false, isRamadanTomorrow: false,
    });
    expect(solveNight(anchors.yesterday, { ...anchors.today, eventBusy: [] }, rules()).bedAbsMin).toBe(1431);
    expect(solveNight(anchors.yesterday, anchors.today, rules()).bedAbsMin).toBe(1440 + 121);
  });
});
