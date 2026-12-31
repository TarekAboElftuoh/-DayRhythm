/** A leap year of extreme schedules: every block stays legal and every night is usable or honestly missing. */
import { describe, expect, it } from 'vitest';
import type { LifeProfile } from '../../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../../types/dayrhythm';
import { resolvePrayerWindows, weekdayOfIso } from '../../prayer/prayerWindows';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { applySleepDebtRecovery } from '../../rhythm/dailySleepNarrative';
import { computeDailyRhythmPlan } from '../../rhythm/dailyPlan';
import { addDaysToIso, buildDayContext, prayersForDay } from '../../rhythm/dayContext';
import { workSpansFor } from '../../rhythm/workSpans';
import { CAIRO, CAPE_TOWN, datesOf, LONDON, OSLO } from './fixtures.test-helpers';

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const work = (workStart24: string, workEnd24: string): Partial<LifeProfile> =>
  ({ workEnabled: true, workStart24, workEnd24, workDays: EVERY_DAY });
const SCHEDULES: Record<string, Partial<LifeProfile>> = {
  free: {}, office: { ...work('09:00', '17:00'), workDayNapPolicy: 'after_work' },
  dawnShift: work('05:00', '13:00'), nightShift: work('22:00', '06:00'), lateShift: work('14:00', '02:00'),
  bedAtFour: work('18:00', '03:30'), biphasic: { sleepStrategy: 'biphasic_qailulah' },
  shortSleeper: { sleepTargetMinutes: 180 }, debt: { sleepDebtMinutes: 480 },
  dailyFast: { fastingDays: EVERY_DAY, suhoorLeadMinutes: 120 },
};
const profileOf = (name: string): LifeProfile =>
  ({ ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [], ...SCHEDULES[name] });
const hits = (a: readonly number[], b: readonly number[]) => a[0] < b[1] && b[0] < a[1];

function problemsOn(iso: string, name: string, location: typeof CAIRO): string[] {
  const profile = profileOf(name);
  const { plan, prayers } = buildDayContext({
    iso, location, timeZone: location.timeZone!, profile, sunSettings: DEFAULT_SUNLIGHT_SETTINGS,
  });
  const weekday = weekdayOfIso(iso)!;
  const out: string[] = [];
  const shift = workSpansFor(profile, weekday);
  const overnight = shift.some(([, end]) => end === 1440);
  const rest = plan.postFajrDurationMin ? [plan.postFajrStartMin!, plan.postFajrStartMin! + plan.postFajrDurationMin] : null;
  const nap = plan.qailulahDurationMin ? [plan.qailulahStartMin!, plan.qailulahStartMin! + plan.qailulahDurationMin] : null;
  for (const [label, span] of [['rest', rest], ['nap', nap]] as const) {
    if (!span) continue;
    if (resolvePrayerWindows(prayers, profile, weekday).some((w) => hits(span, [w.startMin, w.endMin]))) out.push(`${label} over a prayer`);
    // A 25-minute nap is the documented break inside a day shift.
    const isBreak = label === 'nap' && !overnight && profile.workDayNapPolicy !== 'after_work';
    if (!isBreak && shift.some((s) => hits(span, s))) out.push(`${label} over work`);
    if (span[0] < plan.dayStartMin!) out.push(`${label} before waking`);
  }
  if (rest && nap && hits(rest, nap)) out.push('rest over nap');
  for (const n of [plan.bedtimeMin, plan.wakeMin, plan.totalSleepMin, plan.coreNightSleepMin]) {
    if (!Number.isInteger(n) || n < 0) out.push(`bad number ${n}`);
  }
  if (plan.coreNightSleepMin > 0 && plan.coreNightSleepMin < 90) out.push(`fragment ${plan.coreNightSleepMin}`);
  // Tomorrow's shift may start before Fajr: the night has to end first.
  const next = workSpansFor(profile, (weekday + 1) % 7);
  if (plan.coreNightSleepMin > 0 && next.some(([s, e]) => plan.wakeMin > s && plan.wakeMin < e)) out.push('asleep at work');
  const fajr = prayersForDay(location, addDaysToIso(iso, 1), location.timeZone, 0)[0].adhanMinutes;
  if (plan.wakeMin > fajr) out.push(`wakes after Fajr ${plan.wakeMin}`);
  return out.map((o) => `${iso} ${o}`);
}

/** Clock changes of 2028 (Cairo, London and Oslo) with the evening before and the day after. */
const DST_DATES = ['2028-04-28', '2028-10-26', '2028-10-27', '2028-03-26', '2028-10-29'].flatMap((iso) => [-1, 0, 1].map((d) => addDaysToIso(iso, d)));

describe('sleep under extreme schedules, 2028', () => {
  it.each(Object.keys(SCHEDULES).flatMap((name) => [CAIRO, LONDON, OSLO, CAPE_TOWN].map((loc) => [name, loc.id, loc] as const)))(
    '%s in %s', (name, _id, loc) => {
      // Every third day covers all weekdays and both solstices; the clock changes are named.
      const dates = new Set([...datesOf(2028).filter((_, i) => i % 3 === 0), ...DST_DATES]);
      const bad = [...dates].flatMap((iso) => problemsOn(iso, name, loc));
      expect(bad.slice(0, 5)).toEqual([]);
    }, 30_000);

  it('sleeps before a 05:00 shift instead of skipping the night', () => {
    const bad = datesOf(2028).filter((_, i) => i % 5 === 0).filter((iso) =>
      buildDayContext({ iso, location: CAIRO, timeZone: 'Africa/Cairo', profile: profileOf('dawnShift') }).plan.coreNightSleepMin < 270);
    expect(bad).toEqual([]);
  }, 30_000);
});

describe('one-off nights in Cairo, 2027-01-10', () => {
  const tonight = (events: Array<[number, number]>, patch: Partial<LifeProfile> = {}) =>
    computeDailyRhythmPlan({ ...profileOf('free'), ...patch }, prayersForDay(CAIRO, '2027-01-10', 'Africa/Cairo', 0), {
      todayIso: '2027-01-10', tomorrowIso: '2027-01-11', todayWeekday: 0, tomorrowWeekday: 1, timeZone: 'Africa/Cairo',
      tomorrowPrayers: prayersForDay(CAIRO, '2027-01-11', 'Africa/Cairo', 0), tomorrowExtraBusy: events,
    });

  it('a 04:30 event moves the wake-up to 04:15, and bed by the 30-minute nightly step', () => {
    const plan = tonight([[270, 285]]);
    expect([plan.wakeMin, plan.coreNightSleepMin]).toEqual([255, 430]);
  });

  it('sleep debt never turns a skipped night into a 15-minute one', () => {
    const plan = tonight([[0, 179]], { sleepDebtMinutes: 60 });
    expect([plan.coreNightSleepMin, plan.nightlyRecoveryMin, plan.nightDurationMin]).toEqual([0, 0, 0]);
  });

  it('sleep debt is paid by at most 45 minutes a night and never by more than is owed', () => {
    for (const debt of [0, 5, 10, 30, 31, 90, 480, 9_999, Number.NaN]) {
      const r = applySleepDebtRecovery({
        rawSleepDebtMinutes: debt, bedRealMin: 1300, earliestContinuousBedRealMin: 1200, availableNightMin: 500,
        bedtimeMin: 1300, eveningStudyTrimMin: 0, eveWall: (m) => m,
      });
      expect(r.nightlyRecoveryMin).toBeLessThanOrEqual(Math.min(45, r.sleepDebtMinutes));
      expect(Number.isFinite(r.bedtimeMin)).toBe(true);
    }
  });

  it('a planned nap does not make a normal biphasic night a short one', () => {
    expect(tonight([], { sleepStrategy: 'biphasic_qailulah' })).toMatchObject({ sleepMode: 'long_night', conflictWarningAr: null });
  });
});
