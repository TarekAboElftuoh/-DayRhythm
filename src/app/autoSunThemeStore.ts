import { useSyncExternalStore } from 'react';
import type { DailyRhythmPlan, PrayerTimeItem } from '../types/dayrhythm';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';

export const AUTO_SUN_THEME_KEY = 'dayrhythm_auto_sun_theme_v1';
export const AUTO_SUN_OVERRIDE_KEY = 'dayrhythm_auto_sun_override_v1';

export interface AutoSunOverride {
  sunMode: boolean;
  untilEpochMs: number;
}

export interface SolarEpochWindow {
  sunriseEpochMs: number;
  maghribEpochMs: number;
  nextBoundaryEpochMs: number;
  nextSunMode: boolean;
}

const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const fn of listeners) fn();
}

export function readAutoSunThemeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(AUTO_SUN_THEME_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAutoSunThemeEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_SUN_THEME_KEY, enabled ? '1' : '0');
    window.localStorage.removeItem(AUTO_SUN_OVERRIDE_KEY);
  } catch {
    // ignore storage failures
  }
  notifyListeners();
}

export function subscribeAutoSunTheme(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === 'undefined') {
    return () => { listeners.delete(listener); };
  }
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === AUTO_SUN_THEME_KEY || ev.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useAutoSunThemeEnabled(): boolean {
  return useSyncExternalStore(subscribeAutoSunTheme, readAutoSunThemeEnabled, () => false);
}

export function readAutoSunOverride(nowMs = Date.now()): AutoSunOverride | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTO_SUN_OVERRIDE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !('sunMode' in parsed) || !('untilEpochMs' in parsed)) {
      return null;
    }
    const { sunMode, untilEpochMs } = parsed;
    if (typeof sunMode !== 'boolean' || typeof untilEpochMs !== 'number' || !Number.isFinite(untilEpochMs)) {
      return null;
    }
    // An override lasts until the next sunrise or sunset. Days ahead means a corrupt value that would pin the theme.
    return untilEpochMs > nowMs && untilEpochMs <= nowMs + 2 * 86_400_000 ? { sunMode, untilEpochMs } : null;
  } catch {
    return null;
  }
}

export function setAutoSunOverride(sunMode: boolean, untilEpochMs: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_SUN_OVERRIDE_KEY, JSON.stringify({ sunMode, untilEpochMs }));
  } catch {
    // ignore storage failures
  }
}

export function clearAutoSunOverride(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AUTO_SUN_OVERRIDE_KEY);
  } catch {
    // ignore storage failures
  }
}

/** Read-only sunrise & maghrib minutes from prayers/plan; never mutates prayer times. */
export function resolveSolarMinutes(
  prayers?: readonly PrayerTimeItem[],
  plan?: Pick<DailyRhythmPlan, 'sunriseMin' | 'maghribMin'> | null,
): { sunriseMin: number; maghribMin: number } {
  const sunrise = prayers?.find((p) => p.id === 'sunrise')?.adhanMinutes;
  const maghrib = prayers?.find((p) => p.id === 'maghrib')?.adhanMinutes;
  return {
    sunriseMin: typeof sunrise === 'number' && Number.isFinite(sunrise) ? sunrise : (plan?.sunriseMin ?? 360),
    maghribMin: typeof maghrib === 'number' && Number.isFinite(maghrib) ? maghrib : (plan?.maghribMin ?? 1080),
  };
}

/** Sun theme between [sunriseMin, maghribMin), night theme otherwise. */
export function resolveSolarSunMode(nowMin: number, sunriseMin: number, maghribMin: number): boolean {
  const m = ((nowMin % 1440) + 1440) % 1440;
  const sr = ((sunriseMin % 1440) + 1440) % 1440;
  const mg = ((maghribMin % 1440) + 1440) % 1440;
  return sr <= mg ? m >= sr && m < mg : m >= sr || m < mg;
}

/** Computes today's sunrise/maghrib epochs and the next future solar boundary after `nowMs`. */
export function computeSolarEpochWindow(params: {
  todayIso: string;
  timeZone: string;
  sunriseMin: number;
  maghribMin: number;
  nowMs?: number;
}): SolarEpochWindow {
  const nowMs = params.nowMs ?? Date.now();
  const sunriseEpochMs = zonedMinuteToEpochMs(params.todayIso, params.sunriseMin, params.timeZone);
  const lateSunset = params.maghribMin < params.sunriseMin;
  const maghribEpochMs = zonedMinuteToEpochMs(params.todayIso, params.maghribMin + (lateSunset ? 1440 : 0), params.timeZone);
  if (lateSunset) {
    // Just after midnight in a far-north summer: last evening's sun has not set yet.
    const lastSunset = zonedMinuteToEpochMs(params.todayIso, params.maghribMin, params.timeZone);
    if (nowMs < lastSunset) return { sunriseEpochMs, maghribEpochMs, nextBoundaryEpochMs: lastSunset, nextSunMode: false };
  }

  if (nowMs < sunriseEpochMs) {
    return { sunriseEpochMs, maghribEpochMs, nextBoundaryEpochMs: sunriseEpochMs, nextSunMode: true };
  }
  if (nowMs < maghribEpochMs) {
    return { sunriseEpochMs, maghribEpochMs, nextBoundaryEpochMs: maghribEpochMs, nextSunMode: false };
  }
  let nextSunriseEpochMs = zonedMinuteToEpochMs(params.todayIso, params.sunriseMin + 1440, params.timeZone);
  let dayOffset = 1;
  while (nextSunriseEpochMs <= nowMs && dayOffset < 3) {
    dayOffset += 1;
    nextSunriseEpochMs = zonedMinuteToEpochMs(params.todayIso, params.sunriseMin + dayOffset * 1440, params.timeZone);
  }
  return { sunriseEpochMs, maghribEpochMs, nextBoundaryEpochMs: nextSunriseEpochMs, nextSunMode: true };
}

export function msUntilNextSolarBoundary(params: {
  todayIso: string;
  timeZone: string;
  sunriseMin: number;
  maghribMin: number;
  nowMs?: number;
}): number {
  const nowMs = params.nowMs ?? Date.now();
  const { nextBoundaryEpochMs } = computeSolarEpochWindow({ ...params, nowMs });
  return Math.max(0, nextBoundaryEpochMs - nowMs);
}
