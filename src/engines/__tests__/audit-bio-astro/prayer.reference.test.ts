import { describe, expect, it } from 'vitest';
import { calculateEgyptianPrayerTimes } from '../../prayerEngine';
import { isPrayerDayUsableForLinks } from '../../prayer/prayerWindows';
import { prayersForDay } from '../../rhythm/dayContext';
import { CAIRO, clockDiff, datesOf, NORMAL_CITIES, referenceAsrAltitude, referenceMinute } from './fixtures.test-helpers';

/** Half a minute is rounding to whole minutes; the rest is the gap between the two solar models. */
const TOLERANCE_MIN = 0.75;

describe('prayer times against an independent solar reference, leap year 2028', () => {
  it.each(NORMAL_CITIES)('$id: ordered every day, and all six times agree', (loc) => {
    const bad: string[] = [];
    for (const iso of datesOf(2028)) {
      const day = prayersForDay(loc, iso, loc.timeZone, 0);
      if (!isPrayerDayUsableForLinks(day)) bad.push(`${iso} order`);
      const north = Math.abs(loc.lat) >= 48;
      const saudi = loc.id === 'riyadh';
      const angles = saudi ? [18.5, 0] : north ? [18, 17] : [19.5, 17.5];
      // The angle rules alone only where the sky gets 6 degrees darker than it (`prayer.method.test.ts` has the rest).
      const pure = (side: -1 | 1, angle: number) =>
        referenceMinute(loc, iso, side, -(angle + 6)) === null ? null : referenceMinute(loc, iso, side, -angle);
      const maghrib = referenceMinute(loc, iso, 1, -0.833)!;
      const expected = {
        fajr: pure(-1, angles[0]),
        // Umm al-Qura: a fixed time after the rounded Maghrib, longer in Ramadan.
        isha: saudi ? null : pure(1, angles[1]),
        sunrise: referenceMinute(loc, iso, -1, -0.833),
        dhuhr: referenceMinute(loc, iso, 0)! + 1,
        asr: referenceMinute(loc, iso, 1, referenceAsrAltitude(loc, iso)),
        maghrib,
      };
      for (const [id, min] of Object.entries(expected)) {
        const got = day.find((p) => p.id === id)!.adhanMinutes;
        if (min === null && (id === 'fajr' || id === 'isha')) continue;
        if (min === null || Math.abs(clockDiff(got, min)) > TOLERANCE_MIN) bad.push(`${iso} ${id} ${got} vs ${min}`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 30_000);

  it('a corrupt adhan lead rings at the adhan instead of never', () => {
    const day = calculateEgyptianPrayerTimes(CAIRO, new Date('2027-01-10T12:00:00Z'), Number.NaN);
    expect(day.map((p) => p.alarmMinutes)).toEqual(day.map((p) => p.adhanMinutes));
  });
});
