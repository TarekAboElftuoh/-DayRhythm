import { describe, expect, it } from 'vitest';
import { DEFAULT_SUNLIGHT_SETTINGS, type WeatherHydrationInfo } from '../types/dayrhythm';
import { computeSunlightSessionsWithCloud } from './sunlightHelpers';

describe('computeSunlightSessionsWithCloud', () => {
  it.each([
    { name: 'keeps noon visible when the next hour is clear', forecast: [[12, 90], [13, 10], [14, 90]], blocked: false },
    { name: 'blocks noon when every eligible hour is cloudy', forecast: [[12, 90], [13, 90], [14, 90], [15, 10]], blocked: true },
    { name: 'treats a missing hour as clear', forecast: [[12, 90], [14, 90]], blocked: false },
    { name: 'keeps noon visible without an hourly forecast', forecast: [], blocked: false },
  ])('$name', ({ forecast, blocked }) => {
    const date = '2026-12-08';
    const weather: WeatherHydrationInfo = {
      currentTempC: 24,
      maxTempC: 24,
      weatherCode: 0,
      conditionAr: '',
      icon: '',
      heatBonusMl: 0,
      heatNoteAr: '',
      fetchedAtIso: `${date}T09:00:00Z`,
      hourly: forecast.map(([hour, cloudCover]) => ({ hour, cloudCover, uvIndex: 4, tempC: 24 })),
    };
    const sessions = computeSunlightSessionsWithCloud(
      [],
      weather,
      DEFAULT_SUNLIGHT_SETTINGS,
      11 * 60,
      { dateKey: date, offsets: { morning: 0, noon: 0, evening: 0 } },
      date
    );

    expect(sessions.find((session) => session.id === 'noon')?.isCloudBlocked).toBe(blocked);
  });
});
