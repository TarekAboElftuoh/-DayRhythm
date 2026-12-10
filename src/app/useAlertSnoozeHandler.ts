import { useCallback, useEffect } from 'react';
import type React from 'react';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { LifeProfile, TaskSoundCategory } from '../types/dayrhythm';
import { stopContinuousAlert } from '../engines/audioEngine';
import { triggerHapticWaveform } from '../engines/hapticsEngine';
import { cancelVibration } from '../services/hapticBridge';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { isSunlightAlert, resolveSnoozeMinutes } from './alertAudioPolicy';
import { isOccurrenceDismissed } from './alarmOccurrenceGuard';
import { snoozeTargetMap } from './alertSnoozeTimers';
import { alertRef } from './nativeCard';
import { resolveKeyedSoundFamily } from '../engines/audio/soundRegistry';

export { cancelSnoozeTimersForTarget, cancelTargetAlarms } from './alertSnoozeTimers';

export function useAlertSnoozeHandler(p: {
  lifeProfile: LifeProfile;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  emitCrossDeviceSync: (scope: 'alarm_dismiss', action: string, undoSnapshot?: undefined, extra?: Record<string, unknown>) => void;
  snoozeTimersRef: React.MutableRefObject<number[]>;
  triggerTaskAlert: (
    emoji: string,
    category: TaskSoundCategory,
    opts?: {
      privacyEmoji?: string;
      displayTitle?: string;
      description?: string;
      sourceLabel?: string;
      medicationId?: string;
      medicationDoseTime24?: string;
      taskId?: string;
      taskListId?: string;
      blockId?: string;
      dayTaskId?: string;
      habitId?: string;
      bypassSanctuary?: boolean;
      soundFamily?: PersistentAlertItem['soundFamily'];
    }
  ) => void;
  onAfterSnooze?: (snoozed: PersistentAlertItem) => boolean;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}) {
  const {
    lifeProfile,
    setActiveAudioAlert,
    setPersistentAlert,
    setAlarmRinging,
    emitCrossDeviceSync,
    snoozeTimersRef,
    triggerTaskAlert,
    onAfterSnooze,
    showToast,
  } = p;

  const handleSnoozeAlert = useCallback(
    (alertItem: PersistentAlertItem, minutes?: number, options?: { localOnly?: boolean }) => {
      const safeMin = resolveSnoozeMinutes(minutes, lifeProfile.defaultSnoozeMinutes);
      // A late action for a closed or replaced card must never schedule another ring.
      if (onAfterSnooze?.(alertItem)) return;
      stopContinuousAlert();
      stopNativeAlerts(alertRef(alertItem));
      cancelVibration();
      setActiveAudioAlert(null);
      setPersistentAlert(null);
      setAlarmRinging(false);
      // Preview card: closed locally above; no timer, emit, or re-trigger.
      if (alertItem.isTest) return;
      // Unanswered sunlight card: just close it, no 5-minute repeat. A tapped snooze still works.
      if (options?.localOnly && isSunlightAlert(alertItem)) return;
      if (!options?.localOnly) emitCrossDeviceSync('alarm_dismiss', 'snooze', undefined, { alertId: alertItem.id });
      const timerId = window.setTimeout(() => {
        snoozeTargetMap.delete(timerId);
        snoozeTimersRef.current = snoozeTimersRef.current.filter((id) => id !== timerId);
        // Answered on another device while snoozed: don't ring again.
        if (isOccurrenceDismissed(alertItem.occurrenceKey)) return;
        triggerTaskAlert(alertItem.emoji || alertItem.title, alertItem.category, {
          privacyEmoji: alertItem.emoji,
          displayTitle: alertItem.title,
          description: alertItem.description,
          sourceLabel: options?.localOnly
            ? `${alertItem.sourceLabel} (إعادة تنبيه بعد ${safeMin} د)`
            : `${alertItem.sourceLabel} (مؤجّل ${safeMin} د)`,
          medicationId: alertItem.medicationId,
          medicationDoseTime24: alertItem.medicationDoseTime24,
          taskId: alertItem.taskId,
          taskListId: alertItem.taskListId,
          blockId: alertItem.blockId,
          dayTaskId: alertItem.dayTaskId,
          habitId: alertItem.habitId,
          soundFamily: alertItem.soundFamily ?? resolveKeyedSoundFamily(alertItem.occurrenceKey, alertItem.emoji, alertItem.title),
          // A snoozed bedtime/suhoor/wake alert must ring again, not drop into the sleep inbox.
          // An unanswered (localOnly) bedtime card does not: it would re-ring all night.
          bypassSanctuary:
            /^(suhoor|wake|sleep_nap_wake)_alarm$/.test(alertItem.blockId ?? '') ||
            (alertItem.blockId === 'sleep_alarm' && !options?.localOnly),
        });
      }, safeMin * 60_000);
      snoozeTargetMap.set(timerId, { blockId: alertItem.blockId, taskId: alertItem.taskId, habitId: alertItem.habitId, dayTaskId: alertItem.dayTaskId });
      snoozeTimersRef.current.push(timerId);
      if (!options?.localOnly) {
        triggerHapticWaveform('water_cup');
        showToast(`⏰ تم تأجيل «${alertItem.title}» لمدة ${safeMin} دقيقة وإيقافه على أجهزتك`);
      } else {
        showToast(`⏰ لم يتم الرد خلال دقيقة — سيتم إعادة التنبيه لـ «${alertItem.title}» بعد ${safeMin} دقائق`, 'warning');
      }
    },
    [
      emitCrossDeviceSync,
      lifeProfile.defaultSnoozeMinutes,
      setActiveAudioAlert,
      setAlarmRinging,
      setPersistentAlert,
      showToast,
      snoozeTimersRef,
      triggerTaskAlert,
    ]
  );

  useEffect(() => {
    return () => {
      snoozeTimersRef.current.forEach((id) => {
        snoozeTargetMap.delete(id);
        window.clearTimeout(id);
      });
      snoozeTimersRef.current = [];
    };
  }, [snoozeTimersRef]);

  return { handleSnoozeAlert };
}
