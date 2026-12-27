import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { calculateEgyptianPrayerTimes } from '../engines/prayerEngine';
import { sanitizeLifeProfile } from './sanitizers';
import { hasSavedPreciseLocation, shouldAcceptFix } from './gpsGuards';
import { fetchIpGeoFix } from './ipGeoFix';
import { autoLocateDesktop, followZoneChange, isUnconfiguredLocation, type LocateDeps } from './locationBootstrap';
import type { GpsFix } from './travelGps';

const fresh = sanitizeLifeProfile(DEFAULT_LIFE_PROFILE);
const nyIp: GpsFix = { lat: 40.73, lng: -73.99, cityName: 'New York', timeZone: 'America/New_York', source: 'ip' };

const deps = (over: Partial<LocateDeps> = {}) => {
  const applied: GpsFix[] = [];
  const d = {
    browserTz: 'America/New_York',
    geolocationGranted: vi.fn(async () => false),
    fetchIp: vi.fn(async () => null as GpsFix | null),
    apply: (f: GpsFix) => { applied.push(f); },
    detectGps: vi.fn(),
    ...over,
  };
  return { d, applied };
};
const notEgypt = (f: GpsFix) => f.lng < 0;

afterEach(() => vi.unstubAllGlobals());

describe('fresh profile', () => {
  it('is unconfigured, so a desktop 50 m fix is accepted', () => {
    expect(isUnconfiguredLocation(fresh)).toBe(true);
    const hasSavedPrecise = hasSavedPreciseLocation(fresh);
    expect(shouldAcceptFix({ isMobile: false, precise: false, accuracyM: 50, hasSavedPrecise })).toBe(true);
  });

  it('runs the IP fallback and applies it after the zone city', async () => {
    const { d, applied } = deps({ fetchIp: vi.fn(async () => nyIp) });
    await autoLocateDesktop(fresh, d);
    expect(d.fetchIp).toHaveBeenCalledOnce();
    expect(applied.map((f) => f.source)).toEqual(['zone', 'ip']);
  });

  it('takes the browser zone with matching coordinates even when IP fails', async () => {
    const { d, applied } = deps();
    await autoLocateDesktop(fresh, d);
    expect(applied).toHaveLength(1);
    expect(applied[0].timeZone).toBe('America/New_York');
    expect(notEgypt(applied[0])).toBe(true);
  });

  it('ignores an IP answer on another clock (VPN)', async () => {
    const vpn = { ...nyIp, timeZone: 'Asia/Tokyo' };
    const { d, applied } = deps({ fetchIp: vi.fn(async () => vpn) });
    await autoLocateDesktop(fresh, d);
    expect(applied.map((f) => f.source)).toEqual(['zone']);
  });

  it('leaves a located profile alone, including a GPS home at the default spot', async () => {
    const { d } = deps();
    await autoLocateDesktop(sanitizeLifeProfile({ ...fresh, locationSource: 'gps' }), d);
    await autoLocateDesktop(sanitizeLifeProfile({ ...fresh, currentLat: 31.0409 }), d);
    expect(d.fetchIp).not.toHaveBeenCalled();
    expect(d.geolocationGranted).not.toHaveBeenCalled();
  });
});

describe('a saved profile from before locationSource existed (home at the default spot)', () => {
  const { locationSource: _marker, ...stored } = DEFAULT_LIFE_PROFILE;
  const legacy = sanitizeLifeProfile(stored);

  it('is never relocated, and a coarse fix cannot replace it', async () => {
    const { d, applied } = deps({ browserTz: 'Africa/Cairo', fetchIp: vi.fn(async () => nyIp) });
    await autoLocateDesktop(legacy, d);
    expect(d.fetchIp).not.toHaveBeenCalled();
    expect(applied).toHaveLength(0);
    expect(hasSavedPreciseLocation(legacy)).toBe(true);
  });

  it('stays replaced by the account copy: a local marker does not survive it', () => {
    expect(sanitizeLifeProfile({ ...stored }).locationSource).toBeUndefined();
    expect(fresh.locationSource).toBe('default');
  });
});

describe('phone zone change without GPS permission', () => {
  it('never keeps Egypt coordinates in America/New_York', async () => {
    const { d, applied } = deps();
    expect(await followZoneChange({ ...d, travelling: false })).toBe(true);
    const last = applied[applied.length - 1];
    expect(notEgypt(last)).toBe(true);
    const location = { id: 'x', nameAr: '', nameEn: '', tzOffsetHours: -5, ...last };
    const fajr = calculateEgyptianPrayerTimes(location, new Date('2026-12-16T17:00:00Z'), 0)
      .find((x) => x.id === 'fajr')!.adhanMinutes;
    expect(fajr).toBeGreaterThan(4 * 60);
    expect(fajr).toBeLessThan(7 * 60);
  });

  it('writes nothing when the zone is unknown and IP fails', async () => {
    const { d, applied } = deps({ browserTz: 'Pacific/Fiji' });
    expect(await followZoneChange({ ...d, travelling: false })).toBe(false);
    expect(applied).toHaveLength(0);
  });

  it('never rewrites home while travelling', async () => {
    const { d, applied } = deps();
    await followZoneChange({ ...d, travelling: true });
    expect(applied).toHaveLength(0);
  });
});

describe('IP lookup', () => {
  it('parses coordinates and zone, and returns null on junk', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, json: async () => ({ latitude: '40.73', longitude: '-73.99', city: 'New York', timezone: 'America/New_York' }),
    })));
    expect(await fetchIpGeoFix('UTC')).toEqual(nyIp);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({}) })));
    expect(await fetchIpGeoFix('UTC')).toBeNull();
  });
});
