import { describe, expect, it } from 'vitest';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import type { PrayerTimeItem } from '../types/dayrhythm';
import { msUntilNextSolarPhaseBoundary, resolveFajrMinute, resolveSolarPhase } from './useSolarPhase';

const TODAY = '2026-06-15';
const TZ = 'Africa/Cairo';

const PRAYERS: PrayerTimeItem[] = [
  { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🕌', adhanMinutes: 250, alarmMinutes: 247, isObligatory: true },
  { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '🌅', adhanMinutes: 355, alarmMinutes: 355, isObligatory: false },
  { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🕌', adhanMinutes: 1197, alarmMinutes: 1194, isObligatory: true },
];

describe('useSolarPhase helpers', () => {
  it('classifies dawn, day, dusk, and night phases accurately', () => {
    expect(resolveSolarPhase(249, 250, 355, 1197)).toBe('night');
    expect(resolveSolarPhase(250, 250, 355, 1197)).toBe('dawn');
    expect(resolveSolarPhase(354, 250, 355, 1197)).toBe('dawn');
    expect(resolveSolarPhase(355, 250, 355, 1197)).toBe('day');
    expect(resolveSolarPhase(1196, 250, 355, 1197)).toBe('day');
    expect(resolveSolarPhase(1197, 250, 355, 1197)).toBe('dusk');
    expect(resolveSolarPhase(1241, 250, 355, 1197)).toBe('dusk');
    expect(resolveSolarPhase(1242, 250, 355, 1197)).toBe('night');
  });

  it('reads Fajr adhanMinutes without mutating prayers and falls back when absent', () => {
    const before = PRAYERS.map((p) => p.adhanMinutes);
    expect(resolveFajrMinute(PRAYERS, 355)).toBe(250);
    expect(resolveFajrMinute([], 360)).toBe(270);
    expect(PRAYERS.map((p) => p.adhanMinutes)).toEqual(before);
  });

  it('computes exact ms until the next solar-phase boundary', () => {
    const atDawn = zonedMinuteToEpochMs(TODAY, 300, TZ);
    const sunrise = zonedMinuteToEpochMs(TODAY, 355, TZ);
    expect(msUntilNextSolarPhaseBoundary({ todayIso: TODAY, timeZone: TZ, fajrMin: 250, sunriseMin: 355, maghribMin: 1197, nowMs: atDawn }))
      .toBe(sunrise - atDawn);

    const lateNight = zonedMinuteToEpochMs(TODAY, 1300, TZ);
    const nextFajr = zonedMinuteToEpochMs(TODAY, 250 + 1440, TZ);
    expect(msUntilNextSolarPhaseBoundary({ todayIso: TODAY, timeZone: TZ, fajrMin: 250, sunriseMin: 355, maghribMin: 1197, nowMs: lateNight }))
      .toBe(nextFajr - lateNight);
  });
});
