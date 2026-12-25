import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { applyThemeSwitch, prefersReducedMotion, setThemeColorMeta, syncWindowsTheme } from './themeSwitch';
import type { AppSyncSettings } from '../firebase/typesAndDefaults';
import type { DailyRhythmPlan, PrayerTimeItem } from '../types/dayrhythm';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { trueNowMs } from '../engines/trueClock';
import {
  clearAutoSunOverride, computeSolarEpochWindow, msUntilNextSolarBoundary, readAutoSunOverride,
  resolveSolarMinutes, resolveSolarSunMode, setAutoSunOverride, useAutoSunThemeEnabled,
} from './autoSunThemeStore';
import { useSolarPhase } from '../hooks/useSolarPhase';
import { useAmbientGlassLight } from '../hooks/useAmbientGlassLight';
import { getSaveStatus, subscribeSaveStatus } from '../services/cloudState/saveStatus';

const MAX_TIMEOUT_MS = 2_147_483_647;

export interface UseThemeAndReactiveSyncParams {
  sunMode: boolean;
  setSunMode: Dispatch<SetStateAction<boolean>>;
  appSettingsRef: MutableRefObject<AppSyncSettings>;
  updateAppSettings: (patch: Partial<AppSyncSettings>) => void;
  themeWaveTimerRef: MutableRefObject<number | null>;
  setThemeWaveDirection: Dispatch<SetStateAction<'sun' | 'night' | null>>;
  cloudPausedUntil: number;
  setCloudPausedUntil: Dispatch<SetStateAction<number>>;
  setFirestoreSynced: Dispatch<SetStateAction<boolean>>;
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  activeTimeZone: string;
  todayCairoIso: string;
}

export function useThemeAndReactiveSync(p: UseThemeAndReactiveSyncParams) {
  const {
    sunMode, setSunMode, appSettingsRef, updateAppSettings, themeWaveTimerRef,
    setThemeWaveDirection, cloudPausedUntil, setCloudPausedUntil, setFirestoreSynced,
    prayers, dailyRhythmPlan, activeTimeZone, todayCairoIso,
  } = p;

  const autoSunEnabled = useAutoSunThemeEnabled();
  useSolarPhase({ prayers, dailyRhythmPlan, activeTimeZone, todayCairoIso });
  useAmbientGlassLight();
  const { sunriseMin, maghribMin } = resolveSolarMinutes(prayers, dailyRhythmPlan);
  const sunModeRef = useRef(sunMode);
  sunModeRef.current = sunMode;
  const prevAutoSunRef = useRef(autoSunEnabled);
  const ambientPausedRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.toggle('theme-sun', sunMode);
    setThemeColorMeta(sunMode);
    syncWindowsTheme(sunMode);
  }, [sunMode]);

  const applySmoothTheme = useCallback(
    (nextSun: boolean, persistAndSync = true) => {
      sunModeRef.current = nextSun;
      if (themeWaveTimerRef.current !== null) {
        window.clearTimeout(themeWaveTimerRef.current);
        themeWaveTimerRef.current = null;
      }
      const usedViewTransition = applyThemeSwitch(
        nextSun,
        () => (persistAndSync ? updateAppSettings({ sunMode: nextSun }) : setSunMode(nextSun)),
        prefersReducedMotion(),
      );
      if (usedViewTransition || prefersReducedMotion()) return;
      setThemeWaveDirection(nextSun ? 'sun' : 'night');
      themeWaveTimerRef.current = window.setTimeout(() => {
        themeWaveTimerRef.current = null;
        setThemeWaveDirection(null);
      }, 300);
    },
    [setSunMode, setThemeWaveDirection, themeWaveTimerRef, updateAppSettings],
  );

  useEffect(() => {
    if (!autoSunEnabled) {
      if (prevAutoSunRef.current) {
        prevAutoSunRef.current = false;
        const manualSun = Boolean(appSettingsRef.current.sunMode);
        if (sunModeRef.current !== manualSun) applySmoothTheme(manualSun, false);
      }
      return;
    }
    prevAutoSunRef.current = true;
    let timerId: number | null = null;
    const syncSolarTheme = () => {
      if (timerId !== null) { window.clearTimeout(timerId); timerId = null; }
      const nowMs = trueNowMs();
      const liveTodayIso = getDateIsoInTimeZone(activeTimeZone, new Date(nowMs)) || todayCairoIso;
      const override = readAutoSunOverride(nowMs);
      if (!override) clearAutoSunOverride();
      const nowMin = getNowMinutesInTimeZone(activeTimeZone, new Date(nowMs));
      const desiredSun = override ? override.sunMode : resolveSolarSunMode(nowMin, sunriseMin, maghribMin);
      if (sunModeRef.current !== desiredSun) applySmoothTheme(desiredSun, false);
      const waitMs = msUntilNextSolarBoundary({
        todayIso: liveTodayIso, timeZone: activeTimeZone, sunriseMin, maghribMin, nowMs,
      });
      timerId = window.setTimeout(syncSolarTheme, Math.max(250, Math.min(waitMs + 50, MAX_TIMEOUT_MS)));
    };
    const onVisibility = () => { if (document.visibilityState === 'visible') syncSolarTheme(); };
    syncSolarTheme();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeTimeZone, appSettingsRef, applySmoothTheme, autoSunEnabled, maghribMin, sunriseMin, todayCairoIso]);

  const handleToggleSunMode = useCallback(() => {
    ambientPausedRef.current = true;
    const nextSun = !sunModeRef.current;
    if (autoSunEnabled) {
      const nowMs = trueNowMs();
      const liveTodayIso = getDateIsoInTimeZone(activeTimeZone, new Date(nowMs)) || todayCairoIso;
      const { nextBoundaryEpochMs } = computeSolarEpochWindow({
        todayIso: liveTodayIso, timeZone: activeTimeZone, sunriseMin, maghribMin, nowMs,
      });
      setAutoSunOverride(nextSun, nextBoundaryEpochMs);
      applySmoothTheme(nextSun, false);
      return;
    }
    applySmoothTheme(nextSun, true);
  }, [activeTimeZone, applySmoothTheme, autoSunEnabled, maghribMin, sunriseMin, todayCairoIso]);

  useEffect(() => {
    const onAmbientTheme = () => {
      // Auto-Sun uses solar boundaries when ON; manual sunMode stays authoritative when OFF.
      if (autoSunEnabled || ambientPausedRef.current || !autoSunEnabled) return;
    };
    window.addEventListener('dayrhythm:ambient-theme', onAmbientTheme);
    return () => window.removeEventListener('dayrhythm:ambient-theme', onAmbientTheme);
  }, [autoSunEnabled]);

  useEffect(() => {
    const onQuota = (ev: Event) => {
      setCloudPausedUntil((ev as CustomEvent<{ until?: number }>).detail?.until ?? 0);
      setFirestoreSynced(false);
    };
    window.addEventListener('dayrhythm:cloud-quota', onQuota);
    return () => window.removeEventListener('dayrhythm:cloud-quota', onQuota);
  }, [setCloudPausedUntil, setFirestoreSynced]);

  useEffect(() => {
    if (cloudPausedUntil <= Date.now()) return;
    const id = window.setTimeout(() => setCloudPausedUntil(0), cloudPausedUntil - Date.now() + 500);
    return () => window.clearTimeout(id);
  }, [cloudPausedUntil, setCloudPausedUntil]);

  // Only exhausted retries clear the synced flag; the first confirmed save sets it again.
  useEffect(() => subscribeSaveStatus(() => {
    const { exhausted, lastConfirmedSavedAt } = getSaveStatus();
    if (exhausted) setFirestoreSynced(false);
    else if (lastConfirmedSavedAt !== null) setFirestoreSynced(true);
  }), [setFirestoreSynced]);

  const lastSyncedCreativeSigRef = useRef('');
  const lastSyncedHabitsSigRef = useRef('');
  const lastSyncedMemoriesSigRef = useRef('');
  const lastSyncedQuietSigRef = useRef('');

  return {
    handleToggleSunMode, lastSyncedCreativeSigRef, lastSyncedHabitsSigRef,
    lastSyncedMemoriesSigRef, lastSyncedQuietSigRef,
  };
}
