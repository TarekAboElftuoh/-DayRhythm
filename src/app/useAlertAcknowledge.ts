import { useCallback, useEffect } from 'react';
import type React from 'react';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { stopContinuousAlert } from '../engines/audioEngine';
import { triggerHapticWaveform } from '../engines/hapticsEngine';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { acknowledgeClosedCard } from '../utils/acknowledgedBlocks';
import { removeQueuedAlerts } from './alertQueue';
import { commitAlertDone } from './commitAlertDone';
import { alertRef } from './nativeCard';
import { closeTestAlert } from './testAlertClose';
import { cancelSnoozeTimersForTarget } from './useAlertSnoozeHandler';
import type { UseAudioAlertsParams } from './useAudioAlerts';

type UseAlertAcknowledgeParams = Pick<UseAudioAlertsParams,
  'activeAudioAlert' | 'alarmRinging' | 'clientIdRef' | 'acknowledgedBlockIdsRef' | 'snoozeTimersRef' |
  'setActiveAudioAlert' | 'setPersistentAlert' | 'setAlarmRinging' | 'emitCrossDeviceSync' | 'showToast'
> & {
  persistentAlertRef: React.MutableRefObject<PersistentAlertItem | null>;
  activeOccurrenceKeyRef: React.MutableRefObject<string | undefined>;
  getEffectiveUid: () => string;
};

/** Closing the card on screen: by button, by shaking the phone, or by itself after 12s for one-off sounds. */
export function useAlertAcknowledge(p: UseAlertAcknowledgeParams) {
  const {
    activeAudioAlert, alarmRinging, persistentAlertRef, activeOccurrenceKeyRef, getEffectiveUid, clientIdRef,
    acknowledgedBlockIdsRef, snoozeTimersRef, setActiveAudioAlert, setPersistentAlert, setAlarmRinging,
    emitCrossDeviceSync, showToast,
  } = p;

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
    persistentAlertRef, activeOccurrenceKeyRef,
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

  return handleAcknowledgeAudioAlert;
}
