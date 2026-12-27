import { useCallback, useEffect, useState } from 'react';
import {
  WIN_PREFS_EVENT,
  getWindowsWebView,
  type WindowsSetWinPrefMessage,
  type WindowsWinPrefKey,
  type WindowsWinPrefsDetail,
} from '../../services/nativeBridgeTypes';

export type WindowsPrefKey = 'autoLaunch' | WindowsWinPrefKey;

/** Posts show-native-capsule for older Windows EXE builds without capsuleVisible toggle. */
export function postShowNativeCapsule(): void {
  try {
    getWindowsWebView()?.postMessage?.(JSON.stringify({ type: 'show-native-capsule' }));
  } catch {
    // ignore
  }
}

/**
 * Syncs Windows-host preferences over the frozen `dayrhythm:win-prefs` / `set-win-pref` contract.
 * `capsuleShimmer` and `secondaryAlerts` stay `undefined` until reported by the host (older-EXE skew guard).
 */
export function useWindowsPrefs(isNativeWindowsExe: boolean): {
  prefs: WindowsWinPrefsDetail;
  setPref: (key: WindowsPrefKey, enabled: boolean) => void;
} {
  const [prefs, setPrefs] = useState<WindowsWinPrefsDetail>(() => {
    if (!isNativeWindowsExe || typeof window === 'undefined') return {};
    const bootAuto = (window as Window & { __drWinAutoLaunch?: boolean }).__drWinAutoLaunch;
    return { autoLaunch: typeof bootAuto === 'boolean' ? bootAuto : true };
  });

  useEffect(() => {
    if (!isNativeWindowsExe) return;
    const onWinPrefs = (ev: Event) => {
      const detail = (ev as CustomEvent<WindowsWinPrefsDetail | undefined>).detail;
      if (!detail || typeof detail !== 'object') return;
      setPrefs((prev) => ({
        autoLaunch: typeof detail.autoLaunch === 'boolean' ? detail.autoLaunch : prev.autoLaunch,
        capsuleVisible: typeof detail.capsuleVisible === 'boolean' ? detail.capsuleVisible : prev.capsuleVisible,
        capsuleShimmer: typeof detail.capsuleShimmer === 'boolean' ? detail.capsuleShimmer : prev.capsuleShimmer,
        secondaryAlerts: typeof detail.secondaryAlerts === 'boolean' ? detail.secondaryAlerts : prev.secondaryAlerts,
      }));
    };
    window.addEventListener(WIN_PREFS_EVENT, onWinPrefs);
    try {
      getWindowsWebView()?.postMessage?.('get-win-prefs');
    } catch {
      // ignore
    }
    return () => window.removeEventListener(WIN_PREFS_EVENT, onWinPrefs);
  }, [isNativeWindowsExe]);

  const setPref = useCallback((key: WindowsPrefKey, enabled: boolean) => {
    setPrefs((prev) => ({ ...prev, [key]: enabled }));
    try {
      const bridge = getWindowsWebView();
      if (key === 'autoLaunch') {
        bridge?.postMessage?.(JSON.stringify({ type: 'set-auto-launch', enabled }));
      } else {
        const msg: WindowsSetWinPrefMessage = { type: 'set-win-pref', key, enabled };
        bridge?.postMessage?.(JSON.stringify(msg));
      }
    } catch {
      // ignore
    }
  }, []);

  return { prefs, setPref };
}
