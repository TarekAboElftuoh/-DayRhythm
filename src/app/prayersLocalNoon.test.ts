import { describe, expect, it } from 'vitest';
import type { GeoLocation } from '../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { buildDayContext, prayersForDay } from '../engines/rhythm/dayContext';
import { calculateEgyptianPrayerTimes, getTimeZoneUtcOffsetHours } from '../engines/prayerEngine';
import { localNoon } from '../engines/prayer/localNoon';

const loc = (id: string, lat: number, lng: number, timeZone: string): GeoLocation => ({
  id, nameAr: id, nameEn: id, lat, lng, timeZone,
  tzOffsetHours: getTimeZoneUtcOffsetHours(timeZone),
});

const LONDON = loc('london', 51.5074, -0.1278, 'Europe/London');
const NY = loc('ny', 40.7128, -74.006, 'America/New_York');
const SYDNEY = loc('sydney', -33.8688, 151.2093, 'Australia/Sydney');
const MANSOURA = loc('mansoura', 31.0409, 31.3785, 'Africa/Cairo');
const KIRITIMATI = loc('kiritimati', 1.8721, -157.4278, 'Pacific/Kiritimati');

const localTime = (iso: string, tz: string, hh: number, mm: number): Date => {
  const utc = Date.parse(`${iso}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`);
  const at = (ms: number) => utc - getTimeZoneUtcOffsetHours(tz, new Date(ms)) * 3_600_000;
  return new Date(at(at(utc)));
};

describe('prayersForDay uses local noon (DST days never shift by 60 min)', () => {
  it.each([
    ['London spring-forward', LONDON, '2026-03-29', 0, 5],
    ['London fall-back', LONDON, '2026-10-25', 0, 5],
    ['New York spring-forward', NY, '2026-03-08', 0, 5],
    ['Sydney fall-back', SYDNEY, '2026-04-05', 0, 5],
    ['Mansoura fall-back', MANSOURA, '2026-10-29', 23, 55],
  ])('%s (%s) matches buildDayContext and avoids the 60-min shift', (_label, location, iso, hh, mm) => {
    const tz = location.timeZone!;
    const fromHelper = prayersForDay(location, iso, tz, DEFAULT_LIFE_PROFILE.adhanLeadMinutes);
    const fromCtx = buildDayContext({ iso, location, timeZone: tz, profile: DEFAULT_LIFE_PROFILE }).prayers;

    expect(fromHelper.map((p) => [p.id, p.adhanMinutes])).toEqual(fromCtx.map((p) => [p.id, p.adhanMinutes]));

    const oldAtEdge = calculateEgyptianPrayerTimes(location, localTime(iso, tz, hh, mm), DEFAULT_LIFE_PROFILE.adhanLeadMinutes);
    const dhuhrFixed = fromHelper.find((p) => p.id === 'dhuhr')!.adhanMinutes;
    const dhuhrOld = oldAtEdge.find((p) => p.id === 'dhuhr')!.adhanMinutes;
    expect(Math.abs(dhuhrFixed - dhuhrOld)).toBe(60);
  });

  it('Kiritimati (UTC+14) localNoon lands on the exact Intl en-CA date key', () => {
    const noon = localNoon('2026-01-01', KIRITIMATI.timeZone);
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: KIRITIMATI.timeZone }).format(noon);
    expect(key).toBe('2026-01-01');
  });
});
