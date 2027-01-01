import { describe, expect, it, vi } from 'vitest';
import { sanitizeLifeProfile, sanitizeTravelState } from '../../app/sanitizers';
import { sleepContextFor } from '../rhythm/sleepContext';
import { DEFAULT_LIFE_PROFILE } from '../rhythm/constants';
import { computeDailySunlightSessions } from '../sunlightEngine';
import { estimateSeasonalNoonUv } from '../sunlight/seasonalUv';
import { calculateEgyptianPrayerTimes } from './astronomy';
import { browserTimeZone, safeTimeZone } from './browserTimeZone';
import { catalogTimeZone, findCityByName } from './cityLookup';
import { getDateIsoInTimeZone } from './formatting';
import { localNoon } from './localNoon';

vi.mock('./astronomy', async (load) => {
  const real = await load<typeof import('./astronomy')>();
  return { ...real, calculateEgyptianPrayerTimes: vi.fn(real.calculateEgyptianPrayerTimes) };
});

describe('invalid time zone', () => {
  it('falls back to the device zone', () => {
    expect(safeTimeZone('Mars/Olympus')).toBe(browserTimeZone());
    expect(safeTimeZone('Asia/Tokyo')).toBe('Asia/Tokyo');
    expect(sanitizeLifeProfile({ currentTimeZone: 'Mars/Olympus' }).currentTimeZone).toBe(browserTimeZone());
    const travel = sanitizeTravelState({
      location: { id: 't', nameAr: '', nameEn: '', lat: 1, lng: 1, tzOffsetHours: 0, timeZone: 'Mars/Olympus' },
    });
    expect(travel.location.timeZone).toBe(browserTimeZone());
  });
});

describe('UTC+13/+14', () => {
  it.each(['Pacific/Kiritimati', 'Pacific/Auckland', 'Pacific/Apia', 'America/New_York', 'Pacific/Honolulu'])(
    'noon in %s stays on the requested day', (zone) => {
      for (const iso of ['2026-01-15', '2026-07-15']) {
        const noon = localNoon(iso, zone);
        expect(getDateIsoInTimeZone(zone, noon)).toBe(iso);
      }
    });

  it('neighbor-day prayers are computed for yesterday and tomorrow, not a day late', () => {
    const location = { id: 'k', nameAr: '', nameEn: '', lat: 1.87, lng: -157.4, tzOffsetHours: 14, timeZone: 'Pacific/Kiritimati' };
    vi.mocked(calculateEgyptianPrayerTimes).mockClear();
    sleepContextFor({ location, todayIso: '2026-01-15', timeZone: location.timeZone, adhanLeadMinutes: 0 });
    const days = vi.mocked(calculateEgyptianPrayerTimes).mock.calls
      .map(([, date]) => getDateIsoInTimeZone(location.timeZone, date));
    expect(days).toEqual(['2026-01-13', '2026-01-14', '2026-01-16']);
  });
});

describe('hemisphere-aware UV', () => {
  it('gives Sydney summer UV in January and winter UV in July', () => {
    expect(estimateSeasonalNoonUv('2026-01-15', -33.87)).toBe(12);
    expect(estimateSeasonalNoonUv('2026-07-15', -33.87)).toBe(4);
    expect(estimateSeasonalNoonUv('2026-01-15', 31.2)).toBe(4);
    expect(estimateSeasonalNoonUv('2026-01-15')).toBe(4);
  });

  it('reaches the noon session', () => {
    const noonUv = (lat: number) => computeDailySunlightSessions([], null, undefined, 0, undefined, '2026-01-15', lat)
      .find((s) => s.id === 'noon')!.uvIndex;
    expect(noonUv(-33.87)).toBe(12);
    expect(noonUv(DEFAULT_LIFE_PROFILE.currentLat)).toBe(4);
  });
});

describe('city catalog zone', () => {
  it('keeps Egyptian and listed cities, and never assumes Cairo elsewhere', () => {
    expect(findCityByName('المنصورة')?.timeZone).toBe('Africa/Cairo');
    expect(findCityByName('لندن')?.timeZone).toBe('Europe/London');
    const device = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({ timeZone: 'America/Lima' } as Intl.ResolvedDateTimeFormatOptions);
    expect(catalogTimeZone({ nameAr: 'ليما · بيرو', lat: -12.05, lng: -77.04 })).toBe('America/Lima');
    device.mockRestore();
  });
});
