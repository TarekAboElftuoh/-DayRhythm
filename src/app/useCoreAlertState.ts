import { useEffect, useRef, useState } from 'react';
import type { SilentNotificationItem, TaskSoundCategory } from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { stopContinuousAlert, unlockAudioContext } from '../engines/audioEngine';
import { cancelVibration } from '../services/hapticBridge';
import { detectIsMobileDeviceClient } from '../utils/appHelpers/misc';
import { loadSavedSilentNotifications, SILENT_NOTIFS_STORAGE_KEY } from '../utils/appHelpers/storage';
import type { ActiveAlertRef } from './alertMatch';
import { persistedSetter, writeStorage } from '../utils/persistedSetter';

type ActiveAudioAlert = { id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null;

/** Alarm/alert state, snooze timer refs and audio-unlock lifecycle. */
export function useCoreAlertState() {
  const [alarmRinging, setAlarmRinging] = useState<boolean>(false);
  const [silentNotifications, rawSetSilentNotifications] = useState<SilentNotificationItem[]>(loadSavedSilentNotifications);
  const [setSilentNotifications] = useState(() => persistedSetter(rawSetSilentNotifications, (next) =>
    writeStorage(SILENT_NOTIFS_STORAGE_KEY, JSON.stringify(next.slice(0, 25)))));
  const [activeAudioAlert, setActiveAudioAlert] = useState<ActiveAudioAlert>(null);
  const [persistentAlert, setPersistentAlert] = useState<PersistentAlertItem | null>(null);
  const activeAudioAlertRef = useRef<{ id: string; firedAtMs: number } | null>(null);
  const persistentAlertRef = useRef<ActiveAlertRef | null>(null);
  const handledDismissedAlarmIdsRef = useRef<Set<string>>(new Set());
  const snoozeTimersRef = useRef<number[]>([]);
  const alarmRingingRef = useRef<boolean>(alarmRinging);

  useEffect(() => {
    activeAudioAlertRef.current = activeAudioAlert ? { id: activeAudioAlert.id, firedAtMs: Date.now() } : null;
  }, [activeAudioAlert]);
  // Assigned during render so remote dismissals always compare against the card on screen.
  persistentAlertRef.current = persistentAlert
    ? {
        id: persistentAlert.id, createdAtMs: persistentAlert.createdAtMs, occurrenceKey: persistentAlert.occurrenceKey,
        category: persistentAlert.category, blockId: persistentAlert.blockId,
        medicationId: persistentAlert.medicationId, medicationDoseTime24: persistentAlert.medicationDoseTime24,
      }
    : null;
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
    cancelVibration();
  }, []);

  return {
    alarmRinging, setAlarmRinging, alarmRingingRef, silentNotifications, setSilentNotifications,
    activeAudioAlert, setActiveAudioAlert, persistentAlert, setPersistentAlert,
    activeAudioAlertRef, persistentAlertRef, handledDismissedAlarmIdsRef, snoozeTimersRef,
  };
}
