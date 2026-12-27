import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import type { PrayerTimeItem } from '../types/dayrhythm';
import {
  AUTO_SUN_OVERRIDE_KEY,
  AUTO_SUN_THEME_KEY,
  clearAutoSunOverride,
  computeSolarEpochWindow,
  msUntilNextSolarBoundary,
  readAutoSunOverride,
  readAutoSunThemeEnabled,
  resolveSolarMinutes,
  resolveSolarSunMode,
  setAutoSunOverride,
  setAutoSunThemeEnabled,
  subscribeAutoSunTheme,
} from './autoSunThemeStore';

const storage = new Map<string, string>();
const listeners = new Map<string, Set<EventListener>>();

beforeEach(() => {
  storage.clear();
  listeners.clear();
  const mockStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => { storage.set(k, v); },
    removeItem: (k: string) => { storage.delete(k); },
  };
  vi.stubGlobal('window', {
    localStorage: mockStorage,
    addEventListener: (type: string, fn: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      listeners.get(type)?.delete(fn);
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('autoSunThemeStore', () => {
  it('defaults to OFF and toggles with subscriber notification', () => {
    expect(readAutoSunThemeEnabled()).toBe(false);
    const spy = vi.fn();
    const unsub = subscribeAutoSunTheme(spy);

    setAutoSunThemeEnabled(true);
    expect(readAutoSunThemeEnabled()).toBe(true);
    expect(storage.get(AUTO_SUN_THEME_KEY)).toBe('1');
    expect(spy).toHaveBeenCalledTimes(1);

    setAutoSunThemeEnabled(false);
    expect(readAutoSunThemeEnabled()).toBe(false);
    expect(storage.get(AUTO_SUN_THEME_KEY)).toBe('0');
    expect(spy).toHaveBeenCalledTimes(2);
    unsub();
  });

  it('resolves solar sun mode strictly on [sunriseMin, maghribMin)', () => {
    const sunriseMin = 6 * 60 + 15; // 06:15
    const maghribMin = 18 * 60 + 5; // 18:05

    expect(resolveSolarSunMode(0, sunriseMin, maghribMin)).toBe(false);
    expect(resolveSolarSunMode(sunriseMin - 1, sunriseMin, maghribMin)).toBe(false);
    expect(resolveSolarSunMode(sunriseMin, sunriseMin, maghribMin)).toBe(true);
    expect(resolveSolarSunMode(12 * 60, sunriseMin, maghribMin)).toBe(true);
    expect(resolveSolarSunMode(maghribMin - 1, sunriseMin, maghribMin)).toBe(true);
    expect(resolveSolarSunMode(maghribMin, sunriseMin, maghribMin)).toBe(false);
    expect(resolveSolarSunMode(23 * 60 + 59, sunriseMin, maghribMin)).toBe(false);
  });

  it('computes exact boundary epochs including midnight rollover after maghrib', () => {
    const todayIso = '2026-06-15';
    const timeZone = 'Africa/Cairo';
    const sunriseMin = 5 * 60 + 55;
    const maghribMin = 19 * 60 + 57;

    const beforeSunriseMs = zonedMinuteToEpochMs(todayIso, 4 * 60, timeZone);
    const wBefore = computeSolarEpochWindow({ todayIso, timeZone, sunriseMin, maghribMin, nowMs: beforeSunriseMs });
    expect(wBefore.nextBoundaryEpochMs).toBe(wBefore.sunriseEpochMs);
    expect(wBefore.nextSunMode).toBe(true);
    expect(msUntilNextSolarBoundary({ todayIso, timeZone, sunriseMin, maghribMin, nowMs: beforeSunriseMs }))
      .toBe(115 * 60_000);

    const middayMs = zonedMinuteToEpochMs(todayIso, 14 * 60, timeZone);
    const wMid = computeSolarEpochWindow({ todayIso, timeZone, sunriseMin, maghribMin, nowMs: middayMs });
    expect(wMid.nextBoundaryEpochMs).toBe(wMid.maghribEpochMs);
    expect(wMid.nextSunMode).toBe(false);

    const lateNightMs = zonedMinuteToEpochMs(todayIso, 23 * 60 + 30, timeZone);
    const wLate = computeSolarEpochWindow({ todayIso, timeZone, sunriseMin, maghribMin, nowMs: lateNightMs });
    const tomorrowSunriseMs = zonedMinuteToEpochMs(todayIso, sunriseMin + 1440, timeZone);
    expect(wLate.nextBoundaryEpochMs).toBe(tomorrowSunriseMs);
    expect(wLate.nextSunMode).toBe(true);
    expect(msUntilNextSolarBoundary({ todayIso, timeZone, sunriseMin, maghribMin, nowMs: lateNightMs }))
      .toBe(tomorrowSunriseMs - lateNightMs);
  });

  it('keeps temporary manual override active until next solar boundary then expires', () => {
    const boundaryMs = 1_780_000_000_000;
    setAutoSunOverride(false, boundaryMs);

    expect(readAutoSunOverride(boundaryMs - 1000)).toEqual({ sunMode: false, untilEpochMs: boundaryMs });
    expect(readAutoSunOverride(boundaryMs)).toBeNull();
    expect(readAutoSunOverride(boundaryMs + 5000)).toBeNull();

    setAutoSunOverride(true, boundaryMs);
    expect(storage.has(AUTO_SUN_OVERRIDE_KEY)).toBe(true);
    setAutoSunThemeEnabled(true);
    expect(storage.has(AUTO_SUN_OVERRIDE_KEY)).toBe(false);

    setAutoSunOverride(true, boundaryMs);
    clearAutoSunOverride();
    expect(readAutoSunOverride(boundaryMs - 1000)).toBeNull();
  });

  it('reads sunrise and maghrib from prayers without mutating adhanMinutes', () => {
    const prayers: PrayerTimeItem[] = [
      { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '🌅', adhanMinutes: 372, alarmMinutes: 372, isObligatory: false },
      { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🌇', adhanMinutes: 1125, alarmMinutes: 1122, isObligatory: true },
    ];
    const resolved = resolveSolarMinutes(prayers, { sunriseMin: 360, maghribMin: 1080 });
    expect(resolved).toEqual({ sunriseMin: 372, maghribMin: 1125 });
    expect(prayers[0].adhanMinutes).toBe(372);
    expect(prayers[1].adhanMinutes).toBe(1125);
  });
});
