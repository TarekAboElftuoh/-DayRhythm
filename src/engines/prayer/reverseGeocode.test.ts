import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasSavedPreciseCoords, shouldAcceptFix } from '../../app/gpsGuards';
import {
  pickBigDataCloudName,
  pickNominatimName,
  resetReverseGeocodeCache,
  reverseGeocodeCityName,
} from './reverseGeocode';

describe('reverse geocoding priority', () => {
  beforeEach(() => resetReverseGeocodeCache());
  afterEach(() => vi.unstubAllGlobals());

  it('Nominatim prefers village/hamlet over town/suburb', () => {
    expect(pickNominatimName({ village: 'الضهرية', town: 'شربين', county: 'مركز شربين' })).toBe('الضهرية · مركز شربين');
    expect(pickNominatimName({ hamlet: 'عزبة', town: 'شربين', state: 'الدقهلية' })).toBe('عزبة · الدقهلية');
    expect(pickNominatimName({ town: 'شربين', suburb: 'x' })).toBe('شربين');
  });

  it('BigDataCloud takes locality before city', () => {
    expect(pickBigDataCloudName({ city: 'المنصورة', locality: 'الضهرية', principalSubdivision: 'الدقهلية' })).toBe('الضهرية · الدقهلية');
    expect(pickBigDataCloudName({ city: 'المنصورة' })).toBe('المنصورة');
  });

  it('falls back to BigDataCloud (locality first) when Nominatim has no name', async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes('nominatim') ? { address: {} } : { city: 'المنصورة', locality: 'الضهرية', principalSubdivision: 'الدقهلية' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await reverseGeocodeCityName(31.227, 31.6148, 'fb')).toBe('الضهرية · الدقهلية');
    // <500 m away: served from cache, no new requests
    const calls = fetchMock.mock.calls.length;
    expect(await reverseGeocodeCityName(31.2271, 31.6149, 'fb')).toBe('الضهرية · الدقهلية');
    expect(fetchMock.mock.calls.length).toBe(calls);
  });
});

describe('GPS overwrite guards', () => {
  const saved = hasSavedPreciseCoords(31.0409, 31.3785);
  it('detects saved precise coords (not the built-in Shirbin default)', () => {
    expect(saved).toBe(true);
    expect(hasSavedPreciseCoords(31.227, 31.6148)).toBe(false);
    expect(hasSavedPreciseCoords(30.0444, 31.2357)).toBe(true);
  });
  it('desktop IP or coarse fix never overwrites saved precise coords', () => {
    expect(shouldAcceptFix({ isMobile: false, precise: false, hasSavedPrecise: saved })).toBe(false);
    expect(shouldAcceptFix({ isMobile: false, precise: true, accuracyM: 5000, hasSavedPrecise: saved })).toBe(false);
    expect(shouldAcceptFix({ isMobile: false, precise: false, hasSavedPrecise: false })).toBe(true);
  });
  it('mobile rejects accuracy > 150 m when precise coords saved', () => {
    expect(shouldAcceptFix({ isMobile: true, precise: true, accuracyM: 300, hasSavedPrecise: saved })).toBe(false);
    expect(shouldAcceptFix({ isMobile: true, precise: true, accuracyM: 20, hasSavedPrecise: saved })).toBe(true);
  });
});
