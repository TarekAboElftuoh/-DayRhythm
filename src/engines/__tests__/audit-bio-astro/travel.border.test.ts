import { describe, expect, it } from 'vitest';
import { nearestCityTimeZone } from '../../prayer/cityLookup';

describe('coordinates without a zone keep to their own side of a border', () => {
  it.each([
    ['Beirut', 33.8938, 35.5018, 'Asia/Beirut'],
    ['Jerusalem', 31.7683, 35.2137, 'Asia/Jerusalem'],
    ['Gaza', 31.5017, 34.4668, 'Asia/Gaza'],
    ['Calais', 50.9513, 1.8587, 'Europe/Paris'],
    ['Dover', 51.1279, 1.3134, 'Europe/London'],
    ['Eilat', 29.5577, 34.9519, 'Asia/Jerusalem'],
    ['Aqaba', 29.5321, 35.0063, 'Asia/Amman'],
    ['Taba', 29.492, 34.897, 'Africa/Cairo'],
    ['Egyptian Rafah', 31.2833, 34.2333, 'Africa/Cairo'],
    ['Nuweiba', 28.9716, 34.6536, 'Africa/Cairo'],
    ['Sallum', 31.5525, 25.1628, 'Africa/Cairo'],
    ['Sherbin', 31.1965, 31.5245, 'Africa/Cairo'],
    ['Kuwait', 29.3759, 47.9774, 'Asia/Kuwait'],
    ['Damascus', 33.5138, 36.2765, 'Asia/Damascus'],
    ['Tabuk', 28.3835, 36.5662, 'Asia/Riyadh'],
    ['Khafji', 28.4391, 48.4913, 'Asia/Riyadh'],
  ])('%s', (_, lat, lng, zone) => {
    expect(nearestCityTimeZone(lat, lng)).toBe(zone);
  });

  it('a border point never reaches a far town', () => {
    expect(nearestCityTimeZone(34.7324, 36.7137)).toBeNull(); // Homs, not Beirut
    expect(nearestCityTimeZone(32.0836, 23.9764)).toBeNull(); // Tobruk, not Cairo
  });

  it('still says nothing in the middle of an ocean', () => {
    expect(nearestCityTimeZone(0, -140)).toBeNull();
  });
});
