import { describe, expect, it } from 'vitest';
import { DEFAULT_SUNLIGHT_SETTINGS, type GeoLocation, type LifeProfile } from '../../types/dayrhythm';
import { calculateEgyptianPrayerTimes } from '../prayerEngine';
import { localNoon } from '../prayer/localNoon';
import { weekdayOfIso } from '../prayer/prayerWindows';
import { computeScientificHydration, DEFAULT_LIFE_PROFILE } from '../rhythm/constants';
import { addDaysToIso } from '../rhythm/dayContext';
import { computeDailyRhythmPlan } from '../rhythm/dailyPlan';
import { sunGateFrom } from '../rhythm/sleepSolver/buildDayAnchors';
import { heatHydrationFor } from './heatHydration';
import { cupGaps } from './hydrationRules';

const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation =>
  ({ id, nameAr: id, nameEn: id, lat, lng, tzOffsetHours: 0, timeZone });
const MANSOURA = city('Mansoura', 31.0409, 31.3785, 'Africa/Cairo');
const CITIES = [
  MANSOURA, city('London', 51.5074, -0.1278, 'Europe/London'), city('Stockholm', 59.3293, 18.0686, 'Europe/Stockholm'),
  city('New York', 40.7128, -74.006, 'America/New_York'), city('Sydney', -33.8688, 151.2093, 'Australia/Sydney'),
];
const prayersOn = (loc: GeoLocation, iso: string) =>
  calculateEgyptianPrayerTimes(loc, localNoon(iso, loc.timeZone!), 0);
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Real prayer + sleep engines; `ramadan` fasts today and tomorrow (short night), else Mon/Thu. */
function dayPlan(loc: GeoLocation, iso: string, cupSizeMl: number, ramadan = false) {
  const profile: LifeProfile = { ...DEFAULT_LIFE_PROFILE, cupSizeMl, fastingDays: ramadan ? [] : [1, 4] };
  const tomorrowIso = addDaysToIso(iso, 1);
  return computeDailyRhythmPlan(profile, prayersOn(loc, iso), {
    todayWeekday: weekdayOfIso(iso) ?? 0, tomorrowWeekday: weekdayOfIso(tomorrowIso) ?? 0, todayIso: iso, tomorrowIso,
    timeZone: loc.timeZone, fastingOverride: 'auto', specialFastTodayAr: null, specialFastTomorrowAr: null,
    isRamadanToday: ramadan, isRamadanTomorrow: ramadan, sunGate: sunGateFrom(DEFAULT_SUNLIGHT_SETTINGS),
    yesterdayPrayers: prayersOn(loc, addDaysToIso(iso, -1)), tomorrowPrayers: prayersOn(loc, tomorrowIso),
  });
}
const times = (plan: ReturnType<typeof dayPlan>) => plan.hydrationSlots.map((slot) => hhmm(slot.timeMinutes));

describe('winter fasting comfort (real engines)', () => {
  it.each([
    [250, false, '2026-12-17', ['04:35', '16:54', '17:40', '18:10', '18:40', '19:10']],
    [300, false, '2026-12-17', ['04:35', '16:54', '17:45', '18:40', '19:20']],
    [250, true, '2026-12-14', ['04:35', '16:53', '17:40', '18:10', '18:40', '19:10']],
    [300, true, '2026-12-14', ['04:35', '16:53', '17:40', '18:40', '19:10']],
    [250, true, '2026-12-04', ['04:25', '04:50', '16:52', '17:35', '18:40', '19:05']],
  ] as const)('Mansoura %i ml, short night %s, %s', (cup, ramadan, iso, expected) => {
    const plan = dayPlan(MANSOURA, iso, cup, ramadan);
    expect(plan.isFastingToday).toBe(true);
    expect(times(plan)).toEqual(expected);
    expect(plan.hydrationCapDeficitCups ?? 0).toBe(0);
  });

  it.each([
    [250, ['05:05', '15:54', '16:50', '18:10', '18:40', '19:20']],
    [300, ['05:05', '15:54', '17:05', '18:10', '19:15']],
  ] as const)('London %i ml Thu 2026-12-03: Maghrib to Isha is used, not left empty', (cup, expected) => {
    const plan = dayPlan(CITIES[1], '2026-12-03', cup);
    expect(times(plan)).toEqual(expected);
  });

  it.each(CITIES.flatMap((loc) => [250, 300].map((cup) => [loc.id, cup, loc] as const)))(
    '%s %i ml: 30 winter fasts, no cup stacking and the full target',
    (_id, cup, loc) => {
      const start = loc.lat > 0 ? '2026-12-01' : '2027-06-10';
      for (let day = 0; day < 30; day++) {
        const iso = addDaysToIso(start, day);
        const plan = dayPlan(loc, iso, cup, true);
        const minutes = plan.hydrationSlots.map((slot) => slot.timeMinutes);
        const bed = plan.bedtimeMin < 720 ? plan.bedtimeMin + 1440 : plan.bedtimeMin;
        expect(plan.hydrationCapDeficitCups ?? 0, iso).toBe(0);
        for (const [i, minute] of minutes.entries()) {
          if (i) expect(minute - minutes[i - 1], `${iso} gap`).toBeGreaterThanOrEqual(cup === 300 ? 30 : 25);
          expect(minutes.filter((m) => m >= minute && m < minute + 60).length, `${iso} per hour`).toBeLessThanOrEqual(3);
          if (minute !== plan.maghribMin) expect(minute, `${iso} bed`).toBeLessThanOrEqual(bed - 90);
        }
        const afterIftar = minutes.filter((m) => m >= plan.maghribMin && m < plan.maghribMin + 90);
        expect(afterIftar.length, `${iso} post-Iftar`).toBeLessThanOrEqual(3);
      }
    },
    20_000,
  );
});

describe('cup spacing by size', () => {
  it('spaces cups at a 500 ml/h pace, never faster than a 600 ml/h pace', () => {
    expect([100, 250, 300, 500, 1000].map((size) => cupGaps(size))).toEqual([
      [15, 10], [30, 25], [40, 30], [60, 50], [120, 100],
    ]);
  });
});

describe('weather heat', () => {
  it('adds heat only from 32 C; cold, mild and offline keep the baseline', () => {
    expect([null, Number.NaN, -5, 6, 22, 31.9, 32, 33, 35, 36, 38, 43].map((t) => heatHydrationFor(t).heatBonusMl))
      .toEqual([0, 0, 0, 0, 0, 0, 300, 300, 450, 450, 500, 500]);
    expect(heatHydrationFor(6).heatNoteAr).toContain('بارد');
    expect(heatHydrationFor(null).heatNoteAr).toContain('بيانات');
  });

  it('gives fasting days a bounded 35% share of every heat tier', () => {
    const applied = (heat: number) => computeScientificHydration(DEFAULT_LIFE_PROFILE, true, heat).appliedHeatBonusMl;
    expect([0, 300, 450, 500, 800].map(applied)).toEqual([0, 105, 158, 175, 200]);
    expect(computeScientificHydration(DEFAULT_LIFE_PROFILE, false, 300).appliedHeatBonusMl).toBe(300);
  });
});
