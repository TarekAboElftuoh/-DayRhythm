import { describe, it, expect } from 'vitest';
import type { GeoLocation, LifeProfile } from '../../../types/dayrhythm';
import { calendarTailBlocks } from '../../sunlight/calendarHardBlocks';
import { calculateEgyptianPrayerTimes } from '../../prayerEngine';
import { weekdayOfIso } from '../../prayer/prayerWindows';
import { DEFAULT_LIFE_PROFILE } from '../constants';
import { buildPlanAnchors } from './buildDayAnchors';
import { enforceCoreFloor } from './coreFloor';
import { DEFAULT_SLEEP_RULES, type SleepRules } from './solverTypes';
import { solveSleepDay } from './solveSleepDay';

const CAIRO: GeoLocation = { id: 'cairo', nameAr: 'cairo', nameEn: 'cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 0, timeZone: 'Africa/Cairo' };
const TZ = 'Africa/Cairo';
const TODAY = '2027-01-10';
const TOMORROW = '2027-01-11';
const prayersOf = (iso: string) => calculateEgyptianPrayerTimes(CAIRO, new Date(`${iso}T12:00:00Z`));
const rules = (patch: Partial<SleepRules> = {}): SleepRules => ({ ...DEFAULT_SLEEP_RULES, ...patch });
type Busy = Array<[number, number]>;

/** Tonight (TODAY evening -> TOMORROW morning) the way dailyPlan wires it. */
function tonight(profilePatch: Partial<LifeProfile>, r: SleepRules, extraBusy?: Busy, tomorrowExtraBusy?: Busy) {
  const profile = { ...DEFAULT_LIFE_PROFILE, workEnabled: false, ...profilePatch } as LifeProfile;
  const a = buildPlanAnchors({
    profile, prayers: prayersOf(TODAY), yesterdayPrayers: prayersOf('2027-01-09'), tomorrowPrayers: prayersOf(TOMORROW),
    todayWeekday: weekdayOfIso(TODAY) ?? 0, tomorrowWeekday: weekdayOfIso(TOMORROW) ?? 1, todayIso: TODAY, tomorrowIso: TOMORROW,
    timeZone: TZ, extraBusy, tomorrowExtraBusy,
    isFastingToday: false, isFastingTomorrow: false, isRamadanToday: false, isRamadanTomorrow: false,
  });
  return { ...a, plan: solveSleepDay(a.today, a.tomorrow, r, { nextDay: a.tomorrow }) };
}
const totalOf = (p: ReturnType<typeof tonight>['plan']) =>
  p.night.sleepMin + (p.nap?.sleepMin ?? 0) + (p.rest?.sleepMin ?? 0);

describe('sleep solver scenarios', () => {
  it('keeps the post-midnight tail of a 22:00-02:00 event', () => {
    const event = { start: '2027-01-10T22:00:00+02:00', end: '2027-01-11T02:00:00+02:00' };
    expect(calendarTailBlocks([event], TOMORROW, TZ)).toEqual([[0, 119]]);
    expect(calendarTailBlocks([event], TODAY, TZ)).toEqual([]);
  });

  it('never beds inside a 22:00-02:00 event, and its tail leaves a 30-min buffer', () => {
    const { plan } = tonight({}, rules(), [[1320, 1439]], [[0, 119]]);
    expect(plan.night.bedAbsMin).toBeGreaterThanOrEqual(1440 + 120 + 30);
  });

  it.each(['biphasic_qailulah', 'anchor_early_bed'] as const)('%s gets the 90-min recovery nap on a 175-min deficit', (sleepStrategy) => {
    const { plan } = tonight({}, rules({ sleepStrategy }), [[1260, 1424]]);
    expect(plan.night.deficitMin).toBeGreaterThan(45);
    expect(plan.nap).toMatchObject({ sleepMin: 90 });
  });

  it('does not cap the daytime nap after a 22:00-06:00 night shift', () => {
    const shift = { workEnabled: true, workStart24: '22:00', workEnd24: '06:00', workDays: [0, 1, 2, 3, 4, 5, 6] };
    const { plan, tomorrow } = tonight(shift, rules());
    expect(tomorrow.overnightShift).toBe(true);
    expect(plan.rest?.isCore).toBe(true);
    expect(plan.nap?.sleepMin).toBe(90);
    const day = tonight({ ...shift, workStart24: '09:00', workEnd24: '17:00' }, rules(), undefined);
    expect(day.tomorrow.overnightShift).toBe(false);
  });

  it('sizes the daytime core to the gap, not to 450 min', () => {
    // A free day, so every rung fits: only the overshoot cap picks between them.
    const day = { ...tonight({}, rules()).tomorrow, prayerBusy: [], sunBusy: [], workBusy: [], eventBusy: [], maghribMin: 1100 };
    expect(enforceCoreFloor(day, rules(), 150).core?.sleepMin).toBe(270);
    expect(enforceCoreFloor(day, rules(), 90).core?.sleepMin).toBe(360);
    expect(enforceCoreFloor(day, rules(), 0).core?.sleepMin).toBe(450);
    const { plan } = tonight({}, rules(), [[1320, 1439]], [[0, 119]]);
    expect(plan.rest).toMatchObject({ isCore: true, sleepMin: 270 });
    expect(totalOf(plan)).toBeLessThanOrEqual(450 + 45);
  });

  it('drops a night shorter than one 90-min cycle and covers it with a daytime core', () => {
    // Bed lands at 03:30 -> ~80 min of sleep before Suhoor-less wake.
    const { plan } = tonight({}, rules(), undefined, [[0, 179]]);
    expect(plan.night).toMatchObject({ sleepMin: 0, durationMin: 0 });
    expect(plan.coreFeasible).toBe(true);
    expect(plan.rest?.isCore).toBe(true);
  });
});
