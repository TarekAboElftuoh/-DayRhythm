import { useCallback, useEffect } from 'react';
import type React from 'react';
import type { QuietModeType, SharedChangelogEntry } from '../types/dayrhythm';
import type { UserSettingsPayload } from '../services/cloudStateService';
import { resolveQuiet, writeStoredQuiet } from './quietModeState';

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
      showToast('🔊 انتهى مؤقت الهدوء — عاد النظام للوضع العادي تلقائياً');
    };

    const revertTimeoutId = window.setTimeout(revertNow, Math.max(0, targetRevertMs - Date.now()));

    let uiIntervalId: number | null = null;
    const syncRemaining = () => {
      if (resolveQuiet(quietMode, targetRevertMs).mode === 'normal') {
        revertNow();
        return;
      }
      const leftSec = Math.max(0, Math.ceil((targetRevertMs - Date.now()) / 1000));
      setQuietRemainingSec(leftSec);
    };
    const startUiTicker = () => {
      if (uiIntervalId !== null) return;
      uiIntervalId = window.setInterval(syncRemaining, 1000);
    };
    const stopUiTicker = () => {
      if (uiIntervalId === null) return;
      window.clearInterval(uiIntervalId);
      uiIntervalId = null;
    };
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') {
        stopUiTicker();
      } else {
        syncRemaining();
        startUiTicker();
      }
    };

    if (document.visibilityState !== 'hidden') startUiTicker();
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    return () => {
      window.clearTimeout(revertTimeoutId);
      stopUiTicker();
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [quietMode, quietModeRef, quietUntilTs, setQuietMode, setQuietRemainingSec, setQuietUntilTs, showToast]);

  const handleSetQuietMode = useCallback(
    (mode: QuietModeType, durationMinutes: number) => {
      const nowMs = Date.now();
      const untilTs = mode === 'normal' || durationMinutes <= 0 ? null : nowMs + durationMinutes * 60_000;
      quietModeRef.current = mode;
      setQuietMode(mode);
      setQuietUntilTs(untilTs);
      writeStoredQuiet(mode, untilTs, nowMs);
      if (mode === 'normal') {
        setQuietRemainingSec(0);
        showToast('🔊 تم التبديل للوضع العادي الكامل');
      } else if (durationMinutes <= 0) {
        setQuietRemainingSec(0);
        showToast(mode === 'vibrate_only' ? '📳 اهتزاز فقط لحد ما تلغيه' : '🔇 ميوت لحد ما تلغيه');
      } else {
        setQuietRemainingSec(durationMinutes * 60);
        showToast(`🔕 تفعيل وضع الهدوء (${mode}) لمدة ${durationMinutes} دقيقة`);
      }
      appendChangelog('Web/PC', `ضبط وضع الهدوء إلى ${mode}`, `Set quiet mode to ${mode}`);

      const quietPatch: Partial<UserSettingsPayload> & {
        quietUntilTs?: number | null;
        quietModeUpdatedAt?: number;
      } = {
        quietMode: mode,
        quietUntilTs: untilTs,
        quietModeUpdatedAt: nowMs,
        adhanOverrideSilent: adhanOverrideSilentRef.current,
      };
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

  return { handleSetQuietMode, handleCycleQuietMode };
}
