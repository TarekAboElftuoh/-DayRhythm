import React, { useEffect, useState } from 'react';
import {
  CAPSULE_PREFS_EVENT,
  CAPSULE_PREFS_KEY,
  loadCapsulePrefs,
  type CapsuleOrientation,
  type CapsulePrefs,
  type CapsuleSize,
  type CapsuleTrackInfo,
  type DocumentPictureInPictureApi,
  type FloatingPiPCapsuleProps,
  type WebView2Bridge,
} from './pip/types';
import { useNativeWindowsCapsule } from './pip/useNativeWindowsCapsule';
import { useDocumentPiP } from './pip/useDocumentPiP';
import { useVisibleTick } from '../hooks/useVisibleTick';
import { getAndroidBridge, getWindowsWebView } from '../services/nativeBridgeTypes';
import { computePhoneBatteryBadge, getCapsuleSizeTokens } from './capsule/capsuleHelpers';
import { CapsuleInlineSurface, computeCapsuleTimers } from './pip/CapsuleInlineSurface';
import './FloatingPiPCapsule.css';

export type { CapsuleOrientation, CapsuleSize, CapsulePrefs, CapsuleTrackInfo };

type BrowserPiP = DocumentPictureInPictureApi &
  Partial<Pick<EventTarget, 'addEventListener' | 'removeEventListener'>> & {
    readonly window?: Window | null;
  };

export const FloatingPiPCapsule: React.FC<FloatingPiPCapsuleProps> = ({
  nextEmoji,
  nextTitle,
  statusLabel,
  sourceKind,
  countdownText,
  isNow,
  isUrgent,
  targetEpochMs,
  durationSeconds,
  calendarTrack,
  taskTrack,
  upcomingQueue = [],
  focusSession = null,
  phoneBattery,
  capsulePrefs,
  onChangeCapsulePrefs,
  onQuickLogWater,
  nextMedicationQuick = null,
  onQuickTakeMedication,
  onOpenDashboard,
}) => {
  const [visible, setVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [localPrefs, setLocalPrefs] = useState<CapsulePrefs>(loadCapsulePrefs);
  const [quickDoneFlash, setQuickDoneFlash] = useState<string | null>(null);

  const prefs = capsulePrefs ?? localPrefs;

  const updatePrefs = (patch: Partial<CapsulePrefs>) => {
    const next: CapsulePrefs = {
      orientation: patch.orientation ?? prefs.orientation,
      size: patch.size ?? prefs.size,
      soundKey: patch.soundKey ?? prefs.soundKey,
    };
    setLocalPrefs(next);
    try {
      window.localStorage.setItem(CAPSULE_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
    onChangeCapsulePrefs?.(next);
  };

  const flashQuickDone = (msg: string) => {
    setQuickDoneFlash(msg);
    window.setTimeout(() => {
      setQuickDoneFlash((curr) => (curr === msg ? null : curr));
    }, 1800);
  };

  const webviewBridge: WebView2Bridge | undefined = getWindowsWebView();
  const isNativeWindowsExe = Boolean(webviewBridge?.postMessage);
  const isNativeAndroidApk = Boolean(getAndroidBridge());

  const docPiP: BrowserPiP | undefined =
    typeof window !== 'undefined'
      ? (window as Window & { documentPictureInPicture?: BrowserPiP })
          .documentPictureInPicture
      : undefined;
  const supportsDesktopPopout = Boolean(docPiP?.requestWindow);

  const { phoneBatteryFresh, showPhoneChargingBadge, phoneReachedLimit, phoneEtaShort, phoneBatteryBadge } = computePhoneBatteryBadge(phoneBattery);
  const hasDualTimers = Boolean(calendarTrack && taskTrack);
  const isVertical = prefs.orientation === 'vertical';

  const sizeTokens = getCapsuleSizeTokens(prefs.size, isVertical);

  useNativeWindowsCapsule({
    isNativeWindowsExe,
    webviewBridge,
    nextEmoji,
    nextTitle,
    statusLabel,
    sourceKind,
    countdownText,
    isNow,
    isUrgent,
    targetEpochMs,
    durationSeconds,
    calendarTrack,
    taskTrack,
    showPhoneChargingBadge,
    phoneBattery,
    prefs,
    upcomingQueue,
    focusSession,
  });

  const [pipWindow, setPiPWindow] = useState(() => docPiP?.window ?? null);
  useEffect(() => {
    const onEnter = () => setPiPWindow(docPiP?.window ?? null);
    docPiP?.addEventListener?.('enter', onEnter);
    return () => docPiP?.removeEventListener?.('enter', onEnter);
  }, [docPiP]);

  useEffect(() => {
    if (!pipWindow) return;
    const onClose = () => setPiPWindow(null);
    pipWindow.addEventListener('pagehide', onClose);
    return () => pipWindow.removeEventListener('pagehide', onClose);
  }, [pipWindow]);

  const nowTickMs = useVisibleTick(Date.now, 500, {
    enabled: !isNativeAndroidApk && !isNativeWindowsExe,
    secondaryDocument: pipWindow?.document,
  });

  // Settings card (another tree) writes prefs and fires this event; reload them here.
  useEffect(() => {
    const onPrefsChanged = () => setLocalPrefs(loadCapsulePrefs());
    window.addEventListener(CAPSULE_PREFS_EVENT, onPrefsChanged);
    return () => window.removeEventListener(CAPSULE_PREFS_EVENT, onPrefsChanged);
  }, []);

  // Escape closes the options popover without leaving a stale open state.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const timers = computeCapsuleTimers({
    hasDualTimers,
    calendarTrack,
    taskTrack,
    fallbackPrimary: { emoji: nextEmoji, title: nextTitle, statusLabel, countdownText, isNow, isUrgent, targetEpochMs, durationSeconds },
    upcomingQueue,
    nowTickMs,
  });

  const { openBrowserDesktopPopout } = useDocumentPiP({
    docPiP,
    prefs,
    isVertical,
    hasDualTimers,
    calendarTrack,
    taskTrack,
    nextEmoji,
    isUrgent,
    activePrimary: timers.activePrimary,
    activePrimaryClock: timers.activePrimaryClock,
    activePrimaryUrgent: timers.activePrimaryUrgent,
    activeTask: timers.activeTask,
    activeTaskClock: timers.activeTaskClock,
    activeTaskUrgent: timers.activeTaskUrgent,
    phoneBatteryBadge,
    phoneReachedLimit,
    onMenuClose: () => setMenuOpen(false),
  });

  if (isNativeAndroidApk) return null;

  if (isNativeWindowsExe) return null;

  return (
    <div className="desktop-capsule-dock px-4 pb-2 pt-1">
      <CapsuleInlineSurface
        visible={visible}
        onShow={() => setVisible(true)}
        onHide={() => { setVisible(false); setMenuOpen(false); }}
        menuOpen={menuOpen}
        setMenuOpen={setMenuOpen}
        isVertical={isVertical}
        shapeRoundCls="rounded-xl"
        sizeTokens={sizeTokens}
        hasDualTimers={hasDualTimers}
        statusLabel={statusLabel}
        timers={timers}
        phoneBatteryFresh={phoneBatteryFresh}
        phoneBattery={phoneBattery}
        phoneReachedLimit={phoneReachedLimit}
        phoneEtaShort={phoneEtaShort}
        prefs={prefs}
        onUpdatePrefs={updatePrefs}
        quickDoneFlash={quickDoneFlash}
        onFlashQuickDone={flashQuickDone}
        onQuickLogWater={onQuickLogWater}
        nextMedicationQuick={nextMedicationQuick}
        onQuickTakeMedication={onQuickTakeMedication}
        upcomingQueue={upcomingQueue}
        nowTickMs={nowTickMs}
        supportsDesktopPopout={supportsDesktopPopout}
        onOpenPopout={() => void openBrowserDesktopPopout()}
        onOpenDashboard={onOpenDashboard}
      />
    </div>
  );
};
