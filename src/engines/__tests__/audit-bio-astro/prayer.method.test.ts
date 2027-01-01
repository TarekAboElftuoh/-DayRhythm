import { describe, expect, it } from 'vitest';
import type { GeoLocation } from '../../../types/dayrhythm';
import { isInSaudiArabia } from '../../prayer/prayerMethod';
import { prayersForDay } from '../../rhythm/dayContext';
import { clockDiff, datesOf } from './fixtures.test-helpers';

const c = (id: string, lat: number, lng: number, timeZone: string): GeoLocation =>
  ({ id, nameAr: id, nameEn: id, lat, lng, timeZone, tzOffsetHours: 0 });
const day = (loc: GeoLocation, iso: string): number[] =>
  prayersForDay(loc, iso, loc.timeZone, 0).map((p) => p.adhanMinutes);

/** FNV-1a over every adhan minute of 2027-2028, taken from the engine before this change. */
const FROZEN: Array<[string, number, number, string, number]> = [
  ['cairo', 30.0444, 31.2357, 'Africa/Cairo', 0xc87d9bf2],
  ['alexandria', 31.2001, 29.9187, 'Africa/Cairo', 0x527098af],
  ['aswan', 24.0889, 32.8998, 'Africa/Cairo', 0x2e80faae],
  ['matruh', 31.3543, 27.2373, 'Africa/Cairo', 0x7eba9130],
  ['sharm', 27.9158, 34.33, 'Africa/Cairo', 0x7ea21d41],
  ['taba', 29.492, 34.897, 'Africa/Cairo', 0x1a010686],
  ['rafah', 31.287, 34.24, 'Africa/Cairo', 0xe629e7ca],
  ['dubai', 25.2048, 55.2708, 'Asia/Dubai', 0x9102e752],
  ['istanbul', 41.0082, 28.9784, 'Europe/Istanbul', 0x811da3e8],
  ['new-york', 40.7128, -74.006, 'America/New_York', 0xf4b3eb8a],
  // Below 45 degrees the twilight never comes close to failing: nothing changes there.
  ['rome', 41.9028, 12.4964, 'Europe/Rome', 0x744c7d0f],
  ['toronto', 43.6532, -79.3832, 'America/Toronto', 0xb42866a9],
  ['bucharest', 44.4268, 26.1025, 'Europe/Bucharest', 0x7883b606],
];

describe('Egypt and the other unchanged places', () => {
  it.each(FROZEN)('%s keeps every adhan minute of 2027-2028', (id, lat, lng, zone, hash) => {
    const loc = c(id, lat, lng, zone);
    let h = 0x811c9dc5;
    for (const iso of [...datesOf(2027), ...datesOf(2028)]) {
      for (const ch of `${day(loc, iso).join(',')};`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    }
    expect(h).toBe(hash);
  }, 30_000);
});

describe('Umm al-Qura inside Saudi Arabia', () => {
  const inside: Array<[string, number, number]> = [
    ['riyadh', 24.7136, 46.6753], ['makkah', 21.4225, 39.8262], ['jeddah', 21.4858, 39.1925], ['madinah', 24.5247, 39.5692],
    ['dammam', 26.4207, 50.0888], ['tabuk', 28.3835, 36.5662], ['jazan', 16.8892, 42.5611], ['najran', 17.4917, 44.1322],
    ['arar', 30.9753, 41.0381], ['yanbu', 24.0895, 38.0618], ['haql', 29.2927, 34.9386], ['khafji', 28.4391, 48.4913],
  ];
  const outside: Array<[string, number, number]> = [
    ['kuwait', 29.3759, 47.9774], ['manama', 26.2285, 50.586], ['doha', 25.2854, 51.531], ['abudhabi', 24.4539, 54.3773],
    ['muscat', 23.588, 58.3829], ['sanaa', 15.3694, 44.191], ['aqaba', 29.5321, 35.0063], ['amman', 31.9454, 35.9284],
    ['sharm', 27.9158, 34.33], ['taba', 29.492, 34.897], ['nuweiba', 28.9716, 34.6536], ['dahab', 28.5096, 34.5136],
  ];

  it('finds Saudi towns and leaves the neighbours, with or without a zone', () => {
    for (const [id, lat, lng] of inside) {
      expect([id, isInSaudiArabia(c(id, lat, lng, 'Asia/Riyadh'))]).toEqual([id, true]);
    }
    for (const [id, lat, lng] of outside) {
      expect([id, isInSaudiArabia(c(id, lat, lng, ''))]).toEqual([id, false]);
    }
  });

  it('Isha is 90 minutes after Maghrib, 120 in Ramadan, and Fajr uses 18.5 degrees', () => {
    const riyadh = c('riyadh', 24.7136, 46.6753, 'Asia/Riyadh');
    const [fajr, , , , maghrib, isha] = day(riyadh, '2027-01-15');
    expect(isha - maghrib).toBe(90);
    const ramadan = day(riyadh, '2027-02-15');
    expect(ramadan[5] - ramadan[4]).toBe(120);
    const egyptian = day({ ...riyadh, timeZone: 'Asia/Kuwait' }, '2027-01-15');
    expect(fajr - egyptian[0]).toBeGreaterThanOrEqual(3);
  });
});

describe('no jumps at high latitude', () => {
  /** Largest night-to-night move of Fajr or Isha; a clock change is left out. */
  const worst = (lat: number): number => {
    const loc = c('p', lat, 0, 'UTC');
    let previous: number[] | null = null;
    let max = 0;
    for (const iso of [...datesOf(2027), '2028-01-01']) {
      const now = day(loc, iso);
      if (previous) max = Math.max(max, Math.abs(clockDiff(now[0], previous[0])), Math.abs(clockDiff(now[5], previous[5])));
      previous = now;
    }
    return max;
  };

  it.each([45, 47, 48, 49, 51.5, 53, 55, 57, 60])('latitude %s never moves more than a few minutes a night', (lat) => {
    expect(worst(lat)).toBeLessThanOrEqual(12);
    expect(worst(-lat)).toBeLessThanOrEqual(12);
  }, 30_000);

  it('the step at latitude 48 is gone', () => {
    for (const iso of ['2027-01-15', '2027-04-15', '2027-06-01', '2027-09-15']) {
      for (const lat of [45, 48]) {
        const a = day(c('a', lat - 0.01, 0, 'UTC'), iso);
        const b = day(c('b', lat + 0.01, 0, 'UTC'), iso);
        expect(Math.abs(clockDiff(a[0], b[0]))).toBeLessThanOrEqual(2);
        expect(Math.abs(clockDiff(a[5], b[5]))).toBeLessThanOrEqual(2);
      }
    }
  });
});
