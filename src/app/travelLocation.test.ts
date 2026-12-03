import { describe, it, expect } from 'vitest';
import type { TravelState, TravelStatePatch } from '../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import { findCityByName } from '../engines/prayer/cityLookup';
import { DEFAULT_TRAVEL_STATE } from '../utils/schemaMigration';
import { validateAndNormalizeSettingsPatch } from '../utils/settingsPatchValidator';
import { buildTravelFromPatch } from './buildTravelFromPatch';
import { routeGpsFix, travelWithGpsFix, TRAVEL_GPS_LOCATION_ID } from './travelGps';

const profile = { ...DEFAULT_LIFE_PROFILE, currentCityName: 'القاهرة', currentLat: 30.0444, currentLng: 31.2357, currentTimeZone: 'Africa/Cairo' };
const home = { lat: profile.currentLat, lng: profile.currentLng };
const NOW = new Date('2026-12-03T09:00:00Z');
const idle: TravelState = { ...DEFAULT_TRAVEL_STATE, active: false, returnDate: '2026-01-01', deferredMedIds: ['old'] };
const start = (patch: TravelStatePatch, prev = idle) => buildTravelFromPatch(prev, { active: true, ...patch }, profile, NOW);

describe('GPS sync during travel', () => {
  const fix = { lat: 31.2001, lng: 29.9187, cityName: 'الإسكندرية', timeZone: 'Africa/Cairo' };
  const active: TravelState = { ...DEFAULT_TRAVEL_STATE, active: true, location: start({ cityName: 'الرياض' })!.location };

  it('writes home only when not travelling', () => {
    expect(routeGpsFix(idle, home, fix, true)).toBe('home');
    expect(routeGpsFix(active, home, fix, true)).toBe('travel');
    expect(routeGpsFix(active, home, fix, false)).toBe('skip');
  });

  it('keeps a chosen destination while still at home, but follows a GPS trip back', () => {
    expect(routeGpsFix(active, home, home, true)).toBe('skip');
    const moved = travelWithGpsFix(active, fix, home);
    expect(moved.location).toMatchObject({ id: TRAVEL_GPS_LOCATION_ID, lat: fix.lat, lng: fix.lng });
    expect(moved.distanceKm).toBeGreaterThan(150);
    expect(routeGpsFix(moved, home, home, true)).toBe('travel');
  });
});

describe('Gemini start-trip', () => {
  it('resolves destination coordinates and time zone by name', () => {
    const t = start({ cityName: 'الرياض', durationMode: '7d' })!;
    expect(t.location).toMatchObject({ lat: 24.7136, lng: 46.6753, timeZone: 'Asia/Riyadh', tzOffsetHours: 3 });
    expect(t.returnDate).toBe('2026-12-10');
    expect(findCityByName('مكة')?.timeZone).toBe('Asia/Riyadh');
    expect(findCityByName('Alexandria')?.lat).toBe(31.2001);
    expect(findCityByName('المنصورة')?.timeZone).toBe('Africa/Cairo');
  });

  it('uses supplied coordinates and refuses places it cannot locate', () => {
    const t = start({ cityName: 'Tokyo', lat: 35.68, lng: 139.69, timeZone: 'Asia/Tokyo' })!;
    expect(t.location).toMatchObject({ lat: 35.68, timeZone: 'Asia/Tokyo', tzOffsetHours: 9 });
    expect(start({ cityName: 'Tokyo' })).toBeNull();
    expect(start({ cityName: 'Tokyo', lat: 35.68, lng: 139.69 })).toBeNull();
  });

  it('always sets a future return date and drops stale trip data', () => {
    for (const patch of [{}, { returnDate: '2026-12-03' }, { durationMode: 'custom_date' as const }]) {
      expect(start(patch)).toMatchObject({ durationMode: 'custom_date', returnDate: '2026-12-06', deferredMedIds: [] });
    }
    expect(start({ durationMode: 'tomorrow' })?.returnDate).toBe('2026-12-05');
    expect(start({ returnDate: '2026-12-20' })?.returnDate).toBe('2026-12-20');
    expect(start({ durationMode: 'until_return' })?.returnDate).toBeUndefined();
  });

  it('counts days from the destination date so a trip never starts expired', () => {
    const t = buildTravelFromPatch(
      idle, { active: true, cityName: 'Tokyo', lat: 35.68, lng: 139.69, timeZone: 'Asia/Tokyo', durationMode: '1d' },
      profile, new Date('2026-12-03T16:00:00Z')
    )!;
    expect(t.returnDate).toBe('2026-12-05');
  });

  it('passes destination coordinates through the settings validator', () => {
    const destination = { cityName: 'Tokyo', lat: 35.68, lng: 139.69, timeZone: 'Asia/Tokyo' };
    const result = validateAndNormalizeSettingsPatch(profile, { travelState: { active: true, ...destination } }, { lifeProfile: profile });
    expect(result.travelStatePatch).toMatchObject(destination);
    expect(result.blockedKeys.filter((k) => k.startsWith('travelState'))).toEqual([]);
  });

  it('keeps the schedule and destination when editing an active trip', () => {
    const first = start({ cityName: 'دبي', returnDate: '2026-12-09' })!;
    const edited = start({ deferredCategories: ['water'] }, first)!;
    expect(edited.location).toEqual(first.location);
    expect(edited.returnDate).toBe('2026-12-09');
  });
});
