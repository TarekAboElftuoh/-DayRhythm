import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeoLocation } from '../../types/dayrhythm';
import { GPS_FRESH_TIMEOUT_MS, useChatGps } from './useChatGps';

const BASE_LOCATION: GeoLocation = {
  id: 'cairo',
  nameAr: 'القاهرة',
  nameEn: 'Cairo',
  lat: 30.0444,
  lng: 31.2357,
  tzOffsetHours: 2,
  timeZone: 'Africa/Cairo',
};

const SAVED_COORDS = { lat: 30.0444, lng: 31.2357 };

function makePosition(lat: number, lng: number): GeolocationPosition {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy: 10,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: Date.now(),
    toJSON: () => ({}),
  };
}

describe('useChatGps (Pack D)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('falls back to saved coordinates at 6 s when GPS never answers, and ignores a late position', async () => {
    let capturedSuccess: PositionCallback | undefined;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      capturedSuccess = success;
    });
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });

    const setUserCoords = vi.fn();
    const setGpsStatus = vi.fn();
    const { resolveFreshGpsCoords } = useChatGps({
      activeLocation: BASE_LOCATION,
      userCoords: SAVED_COORDS,
      setUserCoords,
      setGpsStatus,
    });

    let resolved: { lat: number; lng: number } | undefined;
    const promise = resolveFreshGpsCoords().then((coords) => {
      resolved = coords;
      return coords;
    });

    await vi.advanceTimersByTimeAsync(GPS_FRESH_TIMEOUT_MS - 1);
    expect(resolved).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toEqual(SAVED_COORDS);
    expect(setUserCoords).not.toHaveBeenCalled();
    expect(setGpsStatus).not.toHaveBeenCalled();

    // Late GPS callback arriving after the 6 s fallback must not overwrite state.
    capturedSuccess?.(makePosition(31.2, 29.9));
    expect(setUserCoords).not.toHaveBeenCalled();
    expect(setGpsStatus).not.toHaveBeenCalled();
  });

  it('aborts immediately during GPS wait and ignores any late position', async () => {
    let capturedSuccess: PositionCallback | undefined;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      capturedSuccess = success;
    });
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });

    const setUserCoords = vi.fn();
    const setGpsStatus = vi.fn();
    const { resolveFreshGpsCoords } = useChatGps({
      activeLocation: BASE_LOCATION,
      userCoords: SAVED_COORDS,
      setUserCoords,
      setGpsStatus,
    });

    const controller = new AbortController();
    const promise = resolveFreshGpsCoords(controller.signal).catch((err) => err);

    await vi.advanceTimersByTimeAsync(1_000);
    controller.abort();

    const err = await promise;
    expect(err).toBeInstanceOf(DOMException);
    expect((err as DOMException).name).toBe('AbortError');

    capturedSuccess?.(makePosition(31.2, 29.9));
    expect(setUserCoords).not.toHaveBeenCalled();
    expect(setGpsStatus).not.toHaveBeenCalled();
  });

  it('rejects immediately if signal is already aborted without calling geolocation', async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });

    const { resolveFreshGpsCoords } = useChatGps({
      activeLocation: BASE_LOCATION,
      userCoords: SAVED_COORDS,
      setUserCoords: vi.fn(),
      setGpsStatus: vi.fn(),
    });

    const controller = new AbortController();
    controller.abort();

    await expect(resolveFreshGpsCoords(controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('returns fresh coordinates and updates state when GPS resolves within 6 s', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      setTimeout(() => success(makePosition(30.1234, 31.5678)), 500);
    });
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });

    const setUserCoords = vi.fn();
    const setGpsStatus = vi.fn();
    const { resolveFreshGpsCoords } = useChatGps({
      activeLocation: BASE_LOCATION,
      userCoords: SAVED_COORDS,
      setUserCoords,
      setGpsStatus,
    });

    const promise = resolveFreshGpsCoords();
    await vi.advanceTimersByTimeAsync(500);

    await expect(promise).resolves.toEqual({ lat: 30.1234, lng: 31.5678 });
    expect(setUserCoords).toHaveBeenCalledWith({ lat: 30.1234, lng: 31.5678 });
    expect(setGpsStatus).toHaveBeenCalledWith('الموقع المباشر (30.1234, 31.5678)');
  });
});
