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
      const expected = {
        // Null while the sky never gets dark enough: the one-seventh-of-night rule applies then.
        fajr: referenceMinute(loc, iso, -1, north ? -18 : -19.5),
        isha: referenceMinute(loc, iso, 1, north ? -17 : -17.5),
        sunrise: referenceMinute(loc, iso, -1, -0.833),
        dhuhr: referenceMinute(loc, iso, 0)! + 1,
        asr: referenceMinute(loc, iso, 1, referenceAsrAltitude(loc, iso)),
        maghrib: referenceMinute(loc, iso, 1, -0.833),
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
