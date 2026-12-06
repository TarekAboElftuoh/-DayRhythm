import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { applyThemeSwitch, prefersReducedMotion } from './themeSwitch';
import type { AppSyncSettings } from '../firebase/typesAndDefaults';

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

}

export function useThemeAndReactiveSync(p: UseThemeAndReactiveSyncParams) {
  const {
    sunMode,
    setSunMode,
    appSettingsRef,
    updateAppSettings,
    themeWaveTimerRef,
    setThemeWaveDirection,
    cloudPausedUntil,
    setCloudPausedUntil,
    setFirestoreSynced,
  } = p;

  useEffect(() => {
    document.documentElement.classList.toggle('theme-sun', sunMode);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sunMode ? '#eef1f4' : '#000000');
  }, [sunMode]);

  const ambientPausedRef = useRef(false);

  const applySmoothTheme = useCallback(
    (nextSun: boolean, persistAndSync = true) => {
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

  const handleToggleSunMode = useCallback(() => {
    ambientPausedRef.current = true;
    // appSettingsRef is written synchronously by updateAppSettings, so rapid taps stay consistent.
    applySmoothTheme(!appSettingsRef.current.sunMode, true);
  }, [appSettingsRef, applySmoothTheme]);

  useEffect(() => {
    const onAmbientTheme = (ev: Event) => {
      if (ambientPausedRef.current) return;
      const detail = (ev as CustomEvent<{ theme?: string } | string>).detail;
      const mode = typeof detail === 'string' ? detail : detail?.theme;
      if (mode !== 'sun' && mode !== 'dark') return;
      const nextSun = mode === 'sun';
      if (appSettingsRef.current.sunMode === nextSun) return;
      // Sensor-driven appearance stays local to this device.
      applySmoothTheme(nextSun, false);
    };
    window.addEventListener('dayrhythm:ambient-theme', onAmbientTheme);
    return () => window.removeEventListener('dayrhythm:ambient-theme', onAmbientTheme);
  }, [appSettingsRef, applySmoothTheme]);

  useEffect(() => {
    const onQuota = (ev: Event) => {
      const until = (ev as CustomEvent<{ until?: number }>).detail?.until ?? 0;
      setCloudPausedUntil(until);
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

  const lastSyncedCreativeSigRef = useRef('');
  const lastSyncedHabitsSigRef = useRef('');
  const lastSyncedMemoriesSigRef = useRef('');
  const lastSyncedQuietSigRef = useRef('');

  return {
    handleToggleSunMode,
    lastSyncedCreativeSigRef,
    lastSyncedHabitsSigRef,
    lastSyncedMemoriesSigRef,
    lastSyncedQuietSigRef,
  };
}
