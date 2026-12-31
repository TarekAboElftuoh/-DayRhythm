import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import { getAndroidBridge, type NativeMedicationSafetyFields } from '../services/nativeBridgeTypes';
import type {
  ActiveSanctuaryState,
  DeletedWorkspaceSnapshot,
  LifeProfile,
  SilentNotificationItem,
  TaskSoundCategory,
} from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { stopContinuousAlert, TASK_SOUND_META } from '../engines/audioEngine';
import { triggerHapticWaveform } from '../engines/hapticsEngine';
import { formatNow12hInTimeZone } from '../engines/prayerEngine';
import { auth } from '../firebase/core';
import { cleanCalendarText } from '../services/api/blockDisplay';
import { commitAlertDone } from './commitAlertDone';
import { hasFiredInSession, isOccurrenceDismissed, markFiredInSession } from './alarmOccurrenceGuard';
import { handleSanctuaryAlert } from './handleSanctuaryAlert';
import { presentAudioAlert } from './presentAudioAlert';
import { ACTIVE_UID_STORAGE_KEY } from '../utils/appHelpers/storage';
import { extractEmojiPair } from '../utils/appHelpers/misc';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { cancelSnoozeTimersForTarget, useAlertSnoozeHandler } from './useAlertSnoozeHandler';
import { resolveAlertRepeatCount, resolveDefaultAlertSourceLabel, type SoundRule } from './alertAudioPolicy';
import { resolveKeyedSoundFamily, type SoundFamily } from '../engines/audio/soundRegistry';
import { enqueueAlert, queuedAlertCount, removeQueuedAlerts, type QueuedAlertEntry } from './alertQueue';
import { useAlertQueuePromotion } from './useAlertQueuePromotion';
import { alertRef, useNativeCardSync } from './nativeCard';
import { closeTestAlert } from './testAlertClose';
import { acknowledgeClosedCard } from '../utils/acknowledgedBlocks';

export interface UseAudioAlertsParams {
  activeAudioAlert: { id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null;
  persistentAlert: PersistentAlertItem | null;
  alarmRinging: boolean;
  activeSanctuary: ActiveSanctuaryState;
  activeTimeZone: string;
  lifeProfile: LifeProfile;
  firebaseUser: User | null;
  authUser: User | null;
  clientIdRef: React.MutableRefObject<string>;
  acknowledgedBlockIdsRef: React.MutableRefObject<Set<string>>;
  snoozeTimersRef: React.MutableRefObject<number[]>;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  setCompletedOverrides: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setSilentNotifications: React.Dispatch<React.SetStateAction<SilentNotificationItem[]>>;
  emitCrossDeviceSync: (
    scope: 'alarm_dismiss' | 'alarm_trigger' | 'all' | 'calendar' | 'clear_notifications' | 'schedule_blocks' | 'settings_patch' | 'tasks',
    action: string,
    undoSnapshotPayload?: DeletedWorkspaceSnapshot,
    extra?: Record<string, unknown>
  ) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useAudioAlerts(p: UseAudioAlertsParams) {
  const {
    activeAudioAlert, persistentAlert, alarmRinging, activeSanctuary, activeTimeZone, lifeProfile,
    firebaseUser, authUser, clientIdRef, acknowledgedBlockIdsRef, snoozeTimersRef, setActiveAudioAlert,
    setPersistentAlert, setAlarmRinging, setCompletedOverrides, setSilentNotifications, emitCrossDeviceSync, showToast,
  } = p;
  const activeOccurrenceKeyRef = useRef<string | undefined>(undefined);
  const persistentAlertRef = useRef<PersistentAlertItem | null>(persistentAlert);
  persistentAlertRef.current = persistentAlert;
  const getEffectiveUid = useCallback(
    () => firebaseUser?.uid || authUser?.uid || auth.currentUser?.uid || localStorage.getItem(ACTIVE_UID_STORAGE_KEY) || '',
    [authUser?.uid, firebaseUser?.uid]
  );

  const presentQueued = useCallback((next: QueuedAlertEntry) => {
    activeOccurrenceKeyRef.current = next.item.occurrenceKey;
    if (next.present) return next.present(next.item);
    presentAudioAlert({
      item: next.item, sanctuary: activeSanctuary, repeatCount: next.repeatCount ?? 1, isRemoteSignal: next.isRemoteSignal,
      bypassSanctuary: next.bypassSanctuary, lifeProfile, firebaseUser, authUser,
      effectiveUid: getEffectiveUid(), clientIdRef, setActiveAudioAlert, setPersistentAlert, emitCrossDeviceSync, showToast,
    });
  }, [activeSanctuary, authUser, clientIdRef, emitCrossDeviceSync, firebaseUser, getEffectiveUid, lifeProfile, setActiveAudioAlert, setPersistentAlert, showToast]);

  useAlertQueuePromotion(persistentAlert, setPersistentAlert, persistentAlertRef, presentQueued);
  useNativeCardSync(persistentAlert);
  const closeHabitAlert = useCallback((habitId: string) => {
    const current = persistentAlertRef.current;
    if (current?.habitId !== habitId) return;
    stopContinuousAlert();
    stopNativeAlerts(alertRef(current));
    persistentAlertRef.current = null;
    activeOccurrenceKeyRef.current = undefined;
    setPersistentAlert(null);
    setActiveAudioAlert(null);
    setAlarmRinging(false);
  }, [setActiveAudioAlert, setAlarmRinging, setPersistentAlert]);

  const handleAcknowledgeAudioAlert = useCallback((opts?: { occurrenceKey?: string; completeLocal?: () => void }) => {
    const current = persistentAlertRef.current;
    const explicitKey = typeof opts?.occurrenceKey === 'string' && opts.occurrenceKey ? opts.occurrenceKey : undefined;
    const completeLocal = typeof opts?.completeLocal === 'function' ? opts.completeLocal : undefined;
    if (current?.isTest && (!explicitKey || current.occurrenceKey === explicitKey)) {
      closeTestAlert(current, { setActiveAudioAlert, setPersistentAlert, setAlarmRinging, persistentAlertRef, activeOccurrenceKeyRef });
      return;
    }
    const effectiveUid = getEffectiveUid();
    const clientId = clientIdRef.current;

    // Late dismissal for a card no longer shown: record it, leave the displayed card alone.
    if (explicitKey && current && current.occurrenceKey !== explicitKey) {
      removeQueuedAlerts((i) => i.occurrenceKey === explicitKey);
      commitAlertDone({
        occurrenceKey: explicitKey, alertId: explicitKey, effectiveUid, clientId, completeLocal,
        closeUi: () => emitCrossDeviceSync('alarm_dismiss', 'dismiss', undefined, { alertId: explicitKey, occurrenceKey: explicitKey }),
      });
      return;
    }

    stopContinuousAlert();
    stopNativeAlerts(explicitKey || alertRef(current));
    const hadAlert = Boolean(activeAudioAlert || current || alarmRinging);
    const title = activeAudioAlert?.title || current?.title || 'التنبيه';
    const alertId = current?.id || activeAudioAlert?.id || 'all';
    const dismissedBlockId = current?.blockId;
    const occurrenceKey = explicitKey || current?.occurrenceKey || activeOccurrenceKeyRef.current;
    activeOccurrenceKeyRef.current = undefined;

    commitAlertDone({
      occurrenceKey, alertId, effectiveUid, clientId, completeLocal,
      closeUi: () => {
        if (dismissedBlockId || current?.taskId) {
          cancelSnoozeTimersForTarget({ blockId: dismissedBlockId, taskId: current?.taskId }, snoozeTimersRef);
        }
        // Closing only silences this occurrence. Completion is completeLocal's job, so no blockId is broadcast.
        if (dismissedBlockId) acknowledgeClosedCard(acknowledgedBlockIdsRef.current, dismissedBlockId, occurrenceKey);

        persistentAlertRef.current = null;
        emitCrossDeviceSync('alarm_dismiss', 'dismiss', undefined, { alertId, occurrenceKey });
        setActiveAudioAlert(null);
        setPersistentAlert(null);
        setAlarmRinging(false);
      },
    });
    triggerHapticWaveform('shake_undo');
    if (hadAlert) showToast(`✓ تم تأكيد تنبيه «${title}»`, 'success');
  }, [
    acknowledgedBlockIdsRef, activeAudioAlert, alarmRinging, emitCrossDeviceSync, getEffectiveUid,
    setActiveAudioAlert, setAlarmRinging, setPersistentAlert, showToast, snoozeTimersRef, clientIdRef,
  ]);

  useEffect(() => {
    if (!activeAudioAlert || activeAudioAlert.isContinuous || activeAudioAlert.category === 'water') return;
    const id = window.setTimeout(() => setActiveAudioAlert(null), 12_000);
    return () => window.clearTimeout(id);
  }, [activeAudioAlert, setActiveAudioAlert]);

  useEffect(() => {
    if (!activeAudioAlert || typeof window === 'undefined') return;
    const onMotion = (e: DeviceMotionEvent) => {
      const acc = e.accelerationIncludingGravity;
      if (!acc) return;
      const gx = (acc.x ?? 0) / 9.81;
      const gy = (acc.y ?? 0) / 9.81;
      const gz = (acc.z ?? 0) / 9.81;
      if (Math.sqrt(gx * gx + gy * gy + gz * gz) > 2.5) handleAcknowledgeAudioAlert();
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [activeAudioAlert, handleAcknowledgeAudioAlert]);

  const triggerTaskAlert = useCallback(
    (
      title: string,
      category: TaskSoundCategory,
      options?: NativeMedicationSafetyFields & {
        bypassSanctuary?: boolean; privacyEmoji?: string; displayTitle?: string; isWakeElectrolyte?: boolean; sourceLabel?: string;
        medicationId?: string; medicationDoseTime24?: string; taskId?: string; taskListId?: string; durationMs?: number;
        description?: string; isRemoteSignal?: boolean; blockId?: string; dayTaskId?: string; habitId?: string;
        occurrenceKey?: string; soundFamily?: SoundFamily; soundRule?: SoundRule; isTest?: boolean; isSnoozeRepeat?: boolean;
      }
    ): boolean => {
      if (options?.occurrenceKey && isOccurrenceDismissed(options.occurrenceKey)) return false;
      if (options?.occurrenceKey && !options.isSnoozeRepeat && hasFiredInSession(options.occurrenceKey)) return false;

      const meta = TASK_SOUND_META[category];
      const privacyBadge = (options?.privacyEmoji || extractEmojiPair(title, meta.icon)).trim();
      const visibleTitle = (options?.displayTitle || title || meta.labelAr).trim();
      const visibleSource = options?.sourceLabel || resolveDefaultAlertSourceLabel(category);
      const durationMs = Math.min(options?.durationMs ?? 60_000, 60_000);
      const visibleDescription = cleanCalendarText(options?.description || '').slice(0, 220);
      const repeatCount = resolveAlertRepeatCount(lifeProfile, category, options);
      const isTest = Boolean(options?.isTest);

      const isAndroidNative = Boolean(getAndroidBridge());

      if (
        !isTest &&
        handleSanctuaryAlert({
          activeSanctuary, lifeProfile, category, visibleTitle, visibleDescription, visibleSource,
          alertKey: options?.occurrenceKey ?? options?.blockId, bypassSanctuary: options?.bypassSanctuary,
          isAndroidNative, activeTimeZone, setSilentNotifications, showToast,
        })
      ) {
        if (options?.occurrenceKey) markFiredInSession(options.occurrenceKey);
        return true;
      }

      const alertId =
        options?.occurrenceKey || `alert_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const nowTime12 = formatNow12hInTimeZone(activeTimeZone, 'ar');
      const item: PersistentAlertItem = {
        id: alertId, emoji: privacyBadge, title: visibleTitle, description: visibleDescription,
        sourceLabel: visibleSource, time12h: nowTime12, category, createdAtMs: Date.now(), durationMs,
        isContinuous: repeatCount === 'continuous', repeatCount, isHydration: category === 'water',
        ...(options?.isWakeElectrolyte && { isWakeElectrolyte: true }),
        medicationId: options?.medicationId, medicationDoseTime24: options?.medicationDoseTime24,
        ...(options?.earliestSafeDoseAtMs !== undefined ? { earliestSafeDoseAtMs: options.earliestSafeDoseAtMs } : {}),
        ...(options?.minimumDoseIntervalMinutes !== undefined ? { minimumDoseIntervalMinutes: options.minimumDoseIntervalMinutes } : {}),
        ...(options?.remainingDoses !== undefined ? { remainingDoses: options.remainingDoses } : {}),
        ...(options?.doseFollowUp !== undefined ? { doseFollowUp: options.doseFollowUp } : {}),
        taskId: options?.taskId, taskListId: options?.taskListId, blockId: options?.blockId, occurrenceKey: options?.occurrenceKey,
        dayTaskId: options?.dayTaskId, habitId: options?.habitId,
        isTest, soundRule: options?.soundRule ?? (isTest ? 'ring' : undefined),
        soundFamily: options?.soundFamily ?? resolveKeyedSoundFamily(options?.occurrenceKey, privacyBadge, visibleTitle),
      };

      // One card at a time on every platform (web, Android WebView, Windows native): the rest wait in FIFO.
      if (persistentAlertRef.current || queuedAlertCount() > 0) {
        const occ = options?.occurrenceKey;
        if (!occ || persistentAlertRef.current?.occurrenceKey !== occ) {
          enqueueAlert({
            item, repeatCount, isRemoteSignal: options?.isRemoteSignal, bypassSanctuary: options?.bypassSanctuary,
          });
          setPersistentAlert((prev) => (prev ? { ...prev, queuedCount: queuedAlertCount() } : prev));
        }
        if (occ) markFiredInSession(occ);
        return true;
      }

      if (options?.occurrenceKey) {
        markFiredInSession(options.occurrenceKey);
        activeOccurrenceKeyRef.current = options.occurrenceKey;
      } else {
        activeOccurrenceKeyRef.current = undefined;
      }

      persistentAlertRef.current = item;
      presentAudioAlert({
        item, sanctuary: activeSanctuary, repeatCount, isRemoteSignal: options?.isRemoteSignal,
        bypassSanctuary: options?.bypassSanctuary, lifeProfile, firebaseUser, authUser, effectiveUid: getEffectiveUid(), clientIdRef,
        setActiveAudioAlert, setPersistentAlert, emitCrossDeviceSync, showToast,
      });
      return true;
    },
    [
      activeSanctuary, activeTimeZone, authUser, clientIdRef, emitCrossDeviceSync, firebaseUser,
      getEffectiveUid, lifeProfile, setActiveAudioAlert, setPersistentAlert, setSilentNotifications, showToast,
    ]
  );

  const { handleSnoozeAlert } = useAlertSnoozeHandler({
    lifeProfile,
    setActiveAudioAlert,
    setPersistentAlert,
    setAlarmRinging,
    emitCrossDeviceSync,
    snoozeTimersRef,
    triggerTaskAlert,
    onAfterSnooze: (snoozed) => {
      const current = persistentAlertRef.current;
      if (current?.id !== snoozed.id) return true;
      persistentAlertRef.current = null;
      return false;
    },
    showToast,
  });

  return { handleAcknowledgeAudioAlert, triggerTaskAlert, handleSnoozeAlert, closeHabitAlert };
}
