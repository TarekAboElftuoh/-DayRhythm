import { useEffect } from 'react';
import type { DailyRhythmPlan, PrayerTimeItem } from '../types/dayrhythm';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import { trueNowMs } from '../engines/trueClock';
import { resolveSolarMinutes } from '../app/autoSunThemeStore';

export type SolarPhase = 'dawn' | 'day' | 'dusk' | 'night';

const MAX_TIMEOUT_MS = 2_147_483_647;
const DUSK_DURATION_MIN = 45;

/** Read-only Fajr minute from prayers; never mutates prayer times. */
export function resolveFajrMinute(
  prayers: readonly PrayerTimeItem[] | undefined,
  sunriseMin: number,
): number {
  const fajr = prayers?.find((p) => p.id === 'fajr')?.adhanMinutes;
  if (typeof fajr === 'number' && Number.isFinite(fajr)) return fajr;
  return Math.max(0, sunriseMin - 90);
}

/** Classifies local minute-of-day into dawn [fajr, sunrise), day [sunrise, maghrib), dusk [maghrib, maghrib+45), else night. */
export function resolveSolarPhase(
  nowMin: number,
  fajrMin: number,
  sunriseMin: number,
  maghribMin: number,
): SolarPhase {
  const m = ((nowMin % 1440) + 1440) % 1440;
  const duskEnd = Math.min(1439, maghribMin + DUSK_DURATION_MIN);
  if (m >= fajrMin && m < sunriseMin) return 'dawn';
  const isDay = maghribMin < sunriseMin ? m >= sunriseMin || m < maghribMin : m >= sunriseMin && m < maghribMin;
  if (isDay) return 'day';
  if (m >= maghribMin && m < duskEnd) return 'dusk';
  return 'night';
}

/** Milliseconds until the next solar-phase boundary after `nowMs`. */
export function msUntilNextSolarPhaseBoundary(params: {
  todayIso: string;
  timeZone: string;
  fajrMin: number;
  sunriseMin: number;
  maghribMin: number;
  nowMs?: number;
}): number {
  const nowMs = params.nowMs ?? Date.now();
  const duskEnd = Math.min(1439, params.maghribMin + DUSK_DURATION_MIN);
  const candidates = [params.fajrMin, params.sunriseMin, params.maghribMin, duskEnd]
    .sort((a, b) => a - b)
    .map((min) => zonedMinuteToEpochMs(params.todayIso, min, params.timeZone));

  for (const epochMs of candidates) {
    if (epochMs > nowMs) return epochMs - nowMs;
  }
  const tomorrowFajr = zonedMinuteToEpochMs(params.todayIso, params.fajrMin + 1440, params.timeZone);
  return Math.max(250, tomorrowFajr - nowMs);
}

export interface UseSolarPhaseParams {
  prayers: readonly PrayerTimeItem[];
  dailyRhythmPlan: Pick<DailyRhythmPlan, 'sunriseMin' | 'maghribMin'>;
  activeTimeZone: string;
  todayCairoIso: string;
}

/** Keeps `html[data-solar-phase]` in sync via one boundary `setTimeout` (no polling). */
export function useSolarPhase({ prayers, dailyRhythmPlan, activeTimeZone, todayCairoIso }: UseSolarPhaseParams): void {
  const { sunriseMin, maghribMin } = resolveSolarMinutes(prayers, dailyRhythmPlan);
  const fajrMin = resolveFajrMinute(prayers, sunriseMin);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    let timerId: number | null = null;
    const sync = () => {
      if (timerId !== null) { window.clearTimeout(timerId); timerId = null; }
      const nowMs = trueNowMs();
      const now = new Date(nowMs);
      const todayIso = getDateIsoInTimeZone(activeTimeZone, now) || todayCairoIso;
      const nowMin = getNowMinutesInTimeZone(activeTimeZone, now);
      document.documentElement.dataset.solarPhase = resolveSolarPhase(nowMin, fajrMin, sunriseMin, maghribMin);
      const waitMs = msUntilNextSolarPhaseBoundary({ todayIso, timeZone: activeTimeZone, fajrMin, sunriseMin, maghribMin, nowMs });
      timerId = window.setTimeout(sync, Math.max(250, Math.min(waitMs + 50, MAX_TIMEOUT_MS)));
    };
    const onVisibility = () => { if (document.visibilityState === 'visible') sync(); };
    sync();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeTimeZone, fajrMin, maghribMin, sunriseMin, todayCairoIso]);
}
