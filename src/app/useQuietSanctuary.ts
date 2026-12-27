import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import type { QuietModeType, SharedChangelogEntry } from '../types/dayrhythm';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import { STORAGE_KEY } from '../utils/appHelpers/storage';
import { resolveQuiet, writeStoredQuiet, type QuietSyncFields } from './quietModeState';
import { toPlainRecord } from './syncBoundaryGuards';

export const QUIET_TOGGLE_EVENT = 'dayrhythm:quiet-toggle' as const;

export interface QuietToggleOptions {
  enabled?: boolean;
  minutes?: number;
  atMs?: number;
}

/** Pure transition for `quiet_toggle` quick action / QS tile (never persists on load). */
export function resolveQuietToggleTransition(
  currentMode: QuietModeType,
  opts?: QuietToggleOptions,
): { mode: QuietModeType; durationMinutes: number } {
  const clampMin = (m: number | undefined) =>
    typeof m === 'number' && Number.isFinite(m) ? Math.max(0, Math.min(720, Math.round(m))) : 30;
  if (opts?.enabled === false) return { mode: 'normal', durationMinutes: 0 };
  if (opts?.enabled === true) {
    return { mode: currentMode === 'normal' ? 'vibrate_only' : currentMode, durationMinutes: clampMin(opts.minutes) };
  }
  return currentMode === 'normal'
    ? { mode: 'vibrate_only', durationMinutes: clampMin(opts?.minutes) }
    : { mode: 'normal', durationMinutes: 0 };
}

export interface UseQuietSanctuaryParams {
  quietMode: QuietModeType;
  quietRemainingSec: number;
  quietUntilTs: number | null;
  quietModeRef: React.MutableRefObject<QuietModeType>;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  adhanOverrideSilentRef: React.MutableRefObject<boolean>;
  saveCloudUserSettingsRef: React.MutableRefObject<(patch: Partial<UserSettingsPayload>) => Promise<void>>;
  pushToTasksVaultRef: React.MutableRefObject<(patch?: Record<string, unknown>) => Promise<void>>;
  setQuietMode: React.Dispatch<React.SetStateAction<QuietModeType>>;
  setQuietUntilTs: React.Dispatch<React.SetStateAction<number | null>>;
  setQuietRemainingSec: React.Dispatch<React.SetStateAction<number>>;
  appendChangelog: (device: SharedChangelogEntry['device'], noteAr: string, noteEn: string) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useQuietSanctuary({
  quietMode,
  quietUntilTs,
  quietModeRef,
  localWriteLockUntilRef,
  adhanOverrideSilentRef,
  saveCloudUserSettingsRef,
  pushToTasksVaultRef,
  setQuietMode,
  setQuietUntilTs,
  setQuietRemainingSec,
  appendChangelog,
  showToast,
}: UseQuietSanctuaryParams) {
  const sliderPreferenceRef = useRef<{ raw: string | null; linked: boolean } | null>(null);

  useEffect(() => {
    // No end time = "until I cancel it". Keyed on the end time, not the ticking remainder,
    // so a resume that finds 0 seconds left cannot cancel the revert.
    if (quietMode === 'normal' || !quietUntilTs) return;

    const targetRevertMs = quietUntilTs;
    let reverted = false;

    const revertNow = () => {
      if (reverted) return;
      reverted = true;
      quietModeRef.current = 'normal';
      setQuietMode('normal');
      setQuietUntilTs(null);
      setQuietRemainingSec(0);
      writeStoredQuiet('normal', null);
      showToast('انتهى مؤقت الهدوء وعاد الوضع العادي');
    };

    const revertTimeoutId = window.setTimeout(revertNow, Math.max(0, targetRevertMs - Date.now()));

    const onVisibilityOrFocus = () => {
      if (document.visibilityState !== 'hidden' && resolveQuiet(quietMode, targetRevertMs).mode === 'normal') {
        revertNow();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    return () => {
      window.clearTimeout(revertTimeoutId);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [quietMode, quietModeRef, quietUntilTs, setQuietMode, setQuietRemainingSec, setQuietUntilTs, showToast]);

  useEffect(() => {
    const bridge = getAndroidBridge();
    if (!bridge?.scheduleExactAlarms) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const previous = sliderPreferenceRef.current;
      if (previous?.raw === raw) return;
      const settings = toPlainRecord(raw ? JSON.parse(raw) : null);
      const linked = toPlainRecord(settings.deviceSettings).alertSliderEnabled !== false;
      if (previous?.linked !== linked) {
        // A settings-only wrapper leaves the cached alarm schedule intact.
        bridge.scheduleExactAlarms(JSON.stringify({ alertSliderLinked: linked }));
      }
      sliderPreferenceRef.current = { raw, linked };
    } catch { /* ignore */ }
  });

  const handleSetQuietMode = useCallback(
    (mode: QuietModeType, durationMinutes: number) => {
      const nowMs = Date.now();
      const untilTs = mode === 'normal' || durationMinutes <= 0 ? null : nowMs + durationMinutes * 60_000;
      quietModeRef.current = mode;
      setQuietMode(mode);
      setQuietUntilTs(untilTs);
      writeStoredQuiet(mode, untilTs, nowMs);
      const label = {
        normal: 'عادي', mute_audio: 'كتم الصوت', vibrate_only: 'اهتزاز فقط', silent_all: 'صامت',
      }[mode];
      if (mode === 'normal') {
        setQuietRemainingSec(0);
        showToast('فُعّل الوضع العادي');
      } else if (durationMinutes <= 0) {
        setQuietRemainingSec(0);
        showToast(`${label} حتى الإلغاء`);
      } else {
        setQuietRemainingSec(durationMinutes * 60);
        showToast(`${label} لمدة ${durationMinutes} دقيقة`);
      }
      appendChangelog('Web/PC', `وضع التنبيه: ${label}`, `Set quiet mode to ${mode}`);

      const quietPatch = {
        quietMode: mode,
        quietUntilTs: untilTs,
        quietModeUpdatedAt: nowMs,
        adhanOverrideSilent: adhanOverrideSilentRef.current,
      } satisfies Partial<UserSettingsPayload> & QuietSyncFields;
      void saveCloudUserSettingsRef.current(quietPatch);
      void pushToTasksVaultRef.current(quietPatch);
    },
    [
      adhanOverrideSilentRef,
      appendChangelog,
      localWriteLockUntilRef,
      pushToTasksVaultRef,
      quietModeRef,
      saveCloudUserSettingsRef,
      setQuietMode,
      setQuietRemainingSec,
      setQuietUntilTs,
      showToast,
    ]
  );

  const handleCycleQuietMode = useCallback(() => {
    const order: QuietModeType[] = ['normal', 'mute_audio', 'vibrate_only', 'silent_all'];
    const next = order[(order.indexOf(quietMode) + 1) % order.length];
    handleSetQuietMode(next, next === 'normal' ? 0 : 30);
  }, [handleSetQuietMode, quietMode]);

  const handleToggleQuiet = useCallback(
    (opts?: QuietToggleOptions): boolean => {
      const next = resolveQuietToggleTransition(quietModeRef.current, opts);
      handleSetQuietMode(next.mode, next.durationMinutes);
      return true;
    },
    [handleSetQuietMode, quietModeRef],
  );

  useEffect(() => {
    const onQuietToggle = (ev: Event) => {
      const detail = (ev as CustomEvent<QuietToggleOptions | undefined>).detail;
      handleToggleQuiet(detail);
    };
    window.addEventListener(QUIET_TOGGLE_EVENT, onQuietToggle);
    return () => window.removeEventListener(QUIET_TOGGLE_EVENT, onQuietToggle);
  }, [handleToggleQuiet]);

  return { handleSetQuietMode, handleCycleQuietMode, handleToggleQuiet };
}
