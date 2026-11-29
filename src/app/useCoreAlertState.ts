import { useEffect, useRef, useState } from 'react';
import type { SilentNotificationItem, TaskSoundCategory } from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { stopContinuousAlert, unlockAudioContext } from '../engines/audioEngine';
import { detectIsMobileDeviceClient, loadSavedSilentNotifications } from '../utils/appHelpers';

type ActiveAudioAlert = { id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null;

/** Alarm/alert state, snooze timer refs and audio-unlock lifecycle. */
export function useCoreAlertState() {
  const [alarmRinging, setAlarmRinging] = useState<boolean>(false);
  const [silentNotifications, setSilentNotifications] = useState<SilentNotificationItem[]>(loadSavedSilentNotifications);
  const [activeAudioAlert, setActiveAudioAlert] = useState<ActiveAudioAlert>(null);
  const [persistentAlert, setPersistentAlert] = useState<PersistentAlertItem | null>(null);
  const activeAudioAlertRef = useRef<{ id: string; firedAtMs: number } | null>(null);
  const persistentAlertRef = useRef<{ id: string; createdAtMs: number } | null>(null);
  const handledDismissedAlarmIdsRef = useRef<Set<string>>(new Set());
  const snoozeTimersRef = useRef<number[]>([]);
  const alarmRingingRef = useRef<boolean>(alarmRinging);

  useEffect(() => {
    activeAudioAlertRef.current = activeAudioAlert ? { id: activeAudioAlert.id, firedAtMs: Date.now() } : null;
  }, [activeAudioAlert]);
  useEffect(() => {
    persistentAlertRef.current = persistentAlert ? { id: persistentAlert.id, createdAtMs: persistentAlert.createdAtMs } : null;
  }, [persistentAlert]);
  useEffect(() => { alarmRingingRef.current = alarmRinging; }, [alarmRinging]);

  // Unlock the AudioContext on the first user gesture (desktop only).
  useEffect(() => {
    if (typeof window === 'undefined' || detectIsMobileDeviceClient()) return;
    let disposed = false;
    const cleanup = () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
    const unlock = () => { cleanup(); if (!disposed) unlockAudioContext(); };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchstart', unlock, { passive: true });
    return () => { disposed = true; cleanup(); };
  }, []);

  // Silence any leftover alert/vibration from a previous session on mount.
  useEffect(() => {
    stopContinuousAlert();
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate(0); } catch { /* ignore */ }
    }
  }, []);

  return {
    alarmRinging, setAlarmRinging, alarmRingingRef, silentNotifications, setSilentNotifications,
    activeAudioAlert, setActiveAudioAlert, persistentAlert, setPersistentAlert,
    activeAudioAlertRef, persistentAlertRef, handledDismissedAlarmIdsRef, snoozeTimersRef,
  };
}
