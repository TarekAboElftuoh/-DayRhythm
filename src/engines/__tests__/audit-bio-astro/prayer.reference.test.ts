import { describe, expect, it } from 'vitest';
import { calculateEgyptianPrayerTimes } from '../../prayerEngine';
import { isPrayerDayUsableForLinks } from '../../prayer/prayerWindows';
import { prayersForDay } from '../../rhythm/dayContext';
import { CAIRO, clockDiff, datesOf, NORMAL_CITIES, referenceAsrAltitude, referenceMinute } from './fixtures.test-helpers';

/** Known drift of the engine's once-a-day sun position, rounding included. Oslo is the worst case. */
const TOLERANCE_MIN = 3;

describe('prayer times against an independent solar reference, leap year 2028', () => {
  it.each(NORMAL_CITIES)('$id: ordered every day, and the sun times agree', (loc) => {
    const bad: string[] = [];
    for (const iso of datesOf(2028)) {
      const day = prayersForDay(loc, iso, loc.timeZone, 0);
      if (!isPrayerDayUsableForLinks(day)) bad.push(`${iso} order`);
      const expected = {
        sunrise: referenceMinute(loc, iso, -1, -0.833),
        dhuhr: referenceMinute(loc, iso, 0)! + 1,
        asr: referenceMinute(loc, iso, 1, referenceAsrAltitude(loc, iso)),
        maghrib: referenceMinute(loc, iso, 1, -0.833),
      };
      for (const [id, min] of Object.entries(expected)) {
        const got = day.find((p) => p.id === id)!.adhanMinutes;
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
