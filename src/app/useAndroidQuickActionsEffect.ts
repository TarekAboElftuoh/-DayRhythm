import { useEffect } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type { SoundRepeatMap, TaskSoundCategory } from '../types/dayrhythm';
import { nativeRingPrefs } from './alertAudioPolicy';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { EmitCrossDeviceSync } from '../types/appTypes';
import { auth } from '../firebase';
import { dismissActiveAlarmInCloud, setCloudAlertSession } from '../services/cloudStateService';
import { stopContinuousAlert, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { formatNow12hInTimeZone, getDateIsoInTimeZone } from '../engines/prayerEngine';
import { medDateFromAlert } from '../engines/rhythm/medDayContext';
import { isSoundFamily, resolveSoundFamily } from '../engines/audio/soundRegistry';
import { ACTIVE_UID_STORAGE_KEY } from '../utils/appHelpers';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';
import { commitAlertDone } from './commitAlertDone';
import { buildCloudAlertTrigger, type CloudAlertDetail } from './cloudAlertTrigger';
import { shouldCloseActive, type ActiveAlertRef } from './alertMatch';
import { DAYTASK_COMPLETE_EVENT } from './completeAlertItem';

export interface UseAndroidQuickActionsEffectParams {
  activeTimeZone: string;
  firebaseUser: User | null;
  authUser: User | null;
  nextMedicationQuick: { id: string; name: string; doseTime24?: string; timeLabel?: string } | null;
  clientIdRef: React.MutableRefObject<string>;
  persistentAlertRef: React.RefObject<ActiveAlertRef | null>;
  handleLogWaterCup: (opts?: { fromRemote?: boolean; waterOpId?: string; dateKey?: string }) => void;
  handleToggleMedication: (medId: string, doseTime?: string, opts?: { fromRemote?: boolean; ensureTaken?: boolean; dateIso?: string; atMs?: number }) => void;
  onCompleteDayTask?: (dayTaskId: string) => void;
  handleSnoozeAlert: (alertItem: PersistentAlertItem, minutes?: number, opts?: { localOnly?: boolean }) => void;
  handleAcknowledgeAudioAlert: (opts?: { occurrenceKey?: string; completeLocal?: () => void }) => void;
  triggerTaskAlert: (title: string, category: TaskSoundCategory, opts?: Record<string, unknown>) => void;
  emitCrossDeviceSync: EmitCrossDeviceSync;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  setSmartChargeAudioActive: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  /** True once hydration history is loaded; native pending queue is NOT consumed before this. */
  hydrationLoaded?: boolean;
  soundRepeats?: SoundRepeatMap;
  ringPauseSeconds?: number;
}

export function useAndroidQuickActionsEffect(p: UseAndroidQuickActionsEffectParams): void {
  // Keep native alarm paths in sync with the configured ring counts + gap (works while app is closed).
  useEffect(() => {
    const nat = (window as Window & { DayRhythmNative?: { setRingPrefs?: (k: string, r: number, g: number) => void } }).DayRhythmNative;
    if (!nat?.setRingPrefs) return;
    const gap = Math.min(6, Math.max(1, p.ringPauseSeconds ?? 2));
    for (const [kind, rep] of nativeRingPrefs(p.soundRepeats)) {
      try { nat.setRingPrefs(kind, rep, gap); } catch { /* ignore */ }
    }
  }, [p.soundRepeats, p.ringPauseSeconds]);

  useEffect(() => {
    const processAndroidQuickActions = (rawJson?: string | null) => {
      if (!rawJson || rawJson === '[]') return;
      try {
        const items = JSON.parse(rawJson) as Array<{ kind?: string; alarmId?: string; occurrenceKey?: string; habitId?: string; medicationId?: string; doseTime24?: string; waterOpId?: string; hydrationDateKey?: string; timestampMs?: number }>;
        if (!Array.isArray(items) || items.length === 0) return;
        const effectiveUid = p.firebaseUser?.uid || p.authUser?.uid || auth.currentUser?.uid || localStorage.getItem(ACTIVE_UID_STORAGE_KEY) || '';
        let lastKey: string | undefined;
        // Decide before processing: completions below may already close the card they own.
        const active = p.persistentAlertRef.current;
        const closesShown = items.some((item) => shouldCloseActive(active, {
          occurrenceKey: item.occurrenceKey || undefined,
          alertId: item.kind === 'water' ? 'water' : item.medicationId || item.alarmId,
          doseTime24: item.doseTime24 || undefined,
        }));
        for (const item of items) {
          const completeLocal = () => {
            // Fused sun-habit card "تم" (native): complete that habit for today.
            if (item.habitId && item.kind !== 'snooze_dismiss') window.dispatchEvent(new CustomEvent('dayrhythm:habit-complete-today', { detail: { habitId: item.habitId } }));
            else if (item.kind === 'water') p.handleLogWaterCup({ waterOpId: item.waterOpId || undefined });
            else if (item.kind === 'medication' && item.medicationId) p.handleToggleMedication(item.medicationId, item.doseTime24 || undefined, { ensureTaken: true, dateIso: medDateFromAlert(item), atMs: item.timestampMs });
            // DayTask alarm "تم": complete the DayTask only. These alarms carry no Google taskId, so no Google Tasks API call exists on this path.
            else if (item.kind === 'task') {
              const dayTaskId = parseDayTaskAlarmId(item.alarmId);
              if (dayTaskId) p.onCompleteDayTask?.(dayTaskId);
            }
          };
          // A native snooze must NOT mark the occurrence dismissed (it re-fires); every other action commits the exact key.
          const key = item.kind === 'snooze_dismiss' ? undefined : item.occurrenceKey || undefined;
          if (key) lastKey = key;
          commitAlertDone({
            occurrenceKey: key,
            alertId: item.alarmId || 'all',
            effectiveUid: key ? effectiveUid : '',
            clientId: p.clientIdRef.current,
            completeLocal,
            closeUi: () => undefined,
          });
        }
        if (closesShown) {
          stopContinuousAlert();
          p.setActiveAudioAlert(null);
          p.setPersistentAlert(null);
          p.setAlarmRinging(false);
        }
        if (effectiveUid) {
          const medItems = items.filter((item) => item.medicationId);
          for (const item of medItems) {
            void dismissActiveAlarmInCloud(effectiveUid, item.medicationId as string, p.clientIdRef.current, { medicationId: item.medicationId, doseTime24: item.doseTime24 || undefined });
          }
          // Only non-medication actions sweep the rest; a dose alarm is stopped by its own dose alone.
          if (medItems.length < items.length) {
            void setCloudAlertSession(effectiveUid, { status: 'dismissed', alertId: 'all', occurrenceKey: lastKey, dismissedBy: p.clientIdRef.current, dismissedAtMs: Date.now() });
            void dismissActiveAlarmInCloud(effectiveUid, 'all', p.clientIdRef.current, { skipMedications: true });
          }
        }
        const onlyMed = items.length === 1 && items[0].medicationId ? items[0] : undefined;
        p.emitCrossDeviceSync('alarm_dismiss', 'native_action', undefined, {
          alertId: lastKey ?? onlyMed?.medicationId, occurrenceKey: lastKey,
          ...(onlyMed ? { medicationId: onlyMed.medicationId, ...(onlyMed.doseTime24 ? { doseTime24: onlyMed.doseTime24 } : {}) } : {}),
        });
        p.showToast(`✓ تمت مزامنة ${items.length} إجراء وإيقاف التنبيه على أجهزتك`, 'success');
      } catch { /* ignore */ }
    };

    const flushAndroidPendingActions = () => {
      const androidBridge = (window as Window & { DayRhythmNative?: { consumePendingNativeActions?: () => string } }).DayRhythmNative;
      // Do not consume the native queue until hydration history exists, else the cup is lost.
      if (p.hydrationLoaded === false) return;
      if (androidBridge?.consumePendingNativeActions) {
        try { processAndroidQuickActions(androidBridge.consumePendingNativeActions()); } catch { /* ignore */ }
      }
    };
    flushAndroidPendingActions();

    const onWaterConfirmed = () => p.handleLogWaterCup();
    const onMedicationConfirmed = (ev: Event) => {
      const detail = (ev as CustomEvent<{ medicationId?: string; doseTime24?: string; occurrenceKey?: string; alarmId?: string }>).detail;
      if (detail?.medicationId) {
        p.handleToggleMedication(detail.medicationId, detail.doseTime24 || undefined, { ensureTaken: true, dateIso: medDateFromAlert(detail) });
        return;
      }
      const shown = p.persistentAlertRef.current;
      if (shown && !shown.medicationId) return; // never close a non-medication card
      stopContinuousAlert();
      stopNativeAlerts();
      p.setActiveAudioAlert(null);
      p.setPersistentAlert(null);
      p.setAlarmRinging(false);
      p.emitCrossDeviceSync('alarm_dismiss', 'med_confirmed', undefined, { alertId: 'medication' });
    };
    const onQuickMedConfirm = () => {
      // Quick confirm is about today's list.
      if (p.nextMedicationQuick) p.handleToggleMedication(p.nextMedicationQuick.id, p.nextMedicationQuick.doseTime24, { ensureTaken: true, dateIso: getDateIsoInTimeZone(p.activeTimeZone) });
      else p.showToast('✓ لا توجد جرعات علاج متبقية اليوم', 'success');
    };
    const onAlertSnoozed = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        id?: string; emoji?: string; title?: string; sourceLabel?: string; category?: TaskSoundCategory;
        isHydration?: boolean; medicationId?: string; medicationDoseTime24?: string; minutes?: number; localOnly?: boolean;
        secondaryEmoji?: string; primaryColorHex?: string; secondaryColorHex?: string; fusedDescriptionAr?: string; habitId?: string;
        occurrenceKey?: string; dayTaskId?: string; taskId?: string; taskListId?: string; blockId?: string; soundFamily?: string;
        description?: string;
      }>).detail;
      const family = detail?.soundFamily;
      const alertItem: PersistentAlertItem = {
        id: detail?.id || `snooze_${Date.now()}`,
        emoji: detail?.emoji || '🔔',
        title: detail?.title || 'تذكير مؤجّل',
        sourceLabel: detail?.sourceLabel || 'إيقاع اليوم',
        time12h: formatNow12hInTimeZone(p.activeTimeZone, 'ar'),
        category: detail?.category || 'general',
        createdAtMs: Date.now(),
        durationMs: 60_000,
        isHydration: Boolean(detail?.isHydration),
        medicationId: detail?.medicationId || undefined,
        medicationDoseTime24: detail?.medicationDoseTime24 || undefined,
        occurrenceKey: detail?.occurrenceKey || undefined,
        habitId: detail?.habitId || undefined,
        // The re-ring is key-less, so a DayTask id must travel on its own.
        dayTaskId: detail?.dayTaskId || parseDayTaskAlarmId(detail?.occurrenceKey) || undefined,
        taskId: detail?.taskId || undefined,
        taskListId: detail?.taskListId || undefined,
        blockId: detail?.blockId || undefined,
        soundFamily: isSoundFamily(family) ? family : undefined,
        // Fused sun-habit alert keeps its card after a native snooze.
        fusion: detail?.habitId && detail.secondaryEmoji
          ? {
              habitId: detail.habitId,
              secondaryEmoji: detail.secondaryEmoji,
              primaryColorHex: detail.primaryColorHex || '#38BDF8',
              secondaryColorHex: detail.secondaryColorHex || '#F59E0B',
              fusedDescriptionAr: detail.fusedDescriptionAr || '',
              soundFamily: resolveSoundFamily({ emoji: detail.secondaryEmoji }),
            }
          : undefined,
        description: detail?.description || detail?.fusedDescriptionAr || undefined,
      };
      p.handleSnoozeAlert(alertItem, detail?.minutes || 5, { localOnly: Boolean(detail?.localOnly) });
    };
    const onNativeQuickActions = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string') processAndroidQuickActions(detail);
      else flushAndroidPendingActions();
    };
    const onAlertDismissed = (ev: Event) => {
      const detail = (ev as CustomEvent<{ remote?: boolean; occurrenceKey?: string; alertId?: string; action?: string }>).detail;
      if (detail?.remote) {
        // Native Android names the alert it closed: only that card may go.
        if (!shouldCloseActive(p.persistentAlertRef.current, {
          occurrenceKey: detail.occurrenceKey || undefined, alertId: detail.alertId || undefined, action: detail.action,
        })) return;
        stopContinuousAlert();
        stopSmartChargeCompleteAlert();
        p.setSmartChargeAudioActive(false);
        p.setActiveAudioAlert(null);
        p.setPersistentAlert(null);
        p.setAlarmRinging(false);
        return;
      }
      p.handleAcknowledgeAudioAlert(detail?.occurrenceKey ? { occurrenceKey: detail.occurrenceKey } : undefined);
    };
    const onCloudAlertTrigger = (ev: Event) => {
      const detail = (ev as CustomEvent<CloudAlertDetail>).detail;
      p.setAlarmRinging(true);
      const t = buildCloudAlertTrigger(detail);
      p.triggerTaskAlert(t.badge, t.kind, t.options);
    };
    const onDayTaskComplete = (ev: Event) => {
      const id = (ev as CustomEvent<{ dayTaskId?: string }>).detail?.dayTaskId;
      if (id) p.onCompleteDayTask?.(id);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') flushAndroidPendingActions(); };

    window.addEventListener('dayrhythm:water-confirmed', onWaterConfirmed);
    window.addEventListener('dayrhythm:medication-confirmed', onMedicationConfirmed);
    window.addEventListener('dayrhythm:quick-med-confirm', onQuickMedConfirm);
    window.addEventListener('dayrhythm:alert-snoozed', onAlertSnoozed);
    window.addEventListener('dayrhythm:native-quick-actions', onNativeQuickActions);
    window.addEventListener('dayrhythm:alert-dismissed', onAlertDismissed);
    window.addEventListener('dayrhythm:cloud-alert-trigger', onCloudAlertTrigger);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(DAYTASK_COMPLETE_EVENT, onDayTaskComplete);
    return () => {
      window.removeEventListener('dayrhythm:water-confirmed', onWaterConfirmed);
      window.removeEventListener('dayrhythm:medication-confirmed', onMedicationConfirmed);
      window.removeEventListener('dayrhythm:quick-med-confirm', onQuickMedConfirm);
      window.removeEventListener('dayrhythm:alert-snoozed', onAlertSnoozed);
      window.removeEventListener('dayrhythm:native-quick-actions', onNativeQuickActions);
      window.removeEventListener('dayrhythm:alert-dismissed', onAlertDismissed);
      window.removeEventListener('dayrhythm:cloud-alert-trigger', onCloudAlertTrigger);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(DAYTASK_COMPLETE_EVENT, onDayTaskComplete);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.activeTimeZone, p.emitCrossDeviceSync, p.handleAcknowledgeAudioAlert, p.handleLogWaterCup, p.handleSnoozeAlert, p.handleToggleMedication, p.nextMedicationQuick, p.showToast, p.hydrationLoaded]);
}
