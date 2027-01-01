import { useEffect, useRef } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type { DayTask, SoundRepeatMap, TaskSoundCategory } from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { EmitCrossDeviceSync } from '../types/appTypes';
import type { LogWaterCupOptions } from './useHydrationHandlers';
import { auth } from '../firebase/core';
import { dismissActiveAlarmInCloud } from '../services/cloudState/alarms';
import { stopContinuousAlert, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { formatNow12hInTimeZone, getDateIsoInTimeZone } from '../engines/prayerEngine';
import { isSoundFamily } from '../engines/audio/soundRegistry';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';
import { medDateFromAlert } from '../engines/rhythm/medDayContext';
import type { ToggleMedicationOptions } from '../hooks/medications/doseActions';
import { closeCompletedHabitAlert, HABIT_REMINDERS_CLEARED_EVENT, type HabitRemindersCleared } from './habitAlarmOccurrences';
import { DEFAULT_VIBRATE_SOUND_FAMILIES, getAndroidBridge, setVibrateSoundFamilies, type AlarmFamily } from '../services/nativeBridgeTypes';
import { ACTIVE_UID_STORAGE_KEY } from '../utils/appHelpers/storage';
import { nativeRingPrefs } from './alertAudioPolicy';
import { dismissDecision, shouldCloseActive, type ActiveAlertRef } from './alertMatch';
import { buildCloudAlertTrigger, type CloudAlertDetail } from './cloudAlertTrigger';
import { commitAlertDone } from './commitAlertDone';
import { DAYTASK_COMPLETE_EVENT } from './completeAlertItem';
import { shouldDismissAlarmForQuickAction } from './quickActionAlarmPolicy';
import { shouldSuppressRemoteHabitOnAndroid } from './remoteAlertSignals';
import { addDismissedKeys, hasFiredInSession, isOccurrenceDismissed, markFiredInSession } from './alarmOccurrenceGuard';
import { enqueueAlert, queuedAlertCount } from './alertQueue';
import { buildUnlockedNativeAlertItem, type NativeFiredAlertDetail } from '../components/mobileAlertModel';
import { isQuickAction, persistQuickAction, QUICK_ACTION_RECEIPT_KEY, readQuickActionReceipts } from './androidQuickActionHelpers';

export { persistQuickAction };

declare global { interface Window { DayRhythmQuickActions?: { postMessage: (data: string) => void } } }

export interface UseAndroidQuickActionsEffectParams {
  activeTimeZone: string;
  firebaseUser: User | null;
  authUser: User | null;
  nextMedicationQuick: { id: string; name: string; doseTime24?: string; dateIso?: string; timeLabel?: string } | null;
  clientIdRef: React.MutableRefObject<string>;
  persistentAlertRef: React.RefObject<(ActiveAlertRef & Pick<PersistentAlertItem, 'habitId' | 'isTest'>) | null>;
  handleLogWaterCup: (opts?: LogWaterCupOptions) => boolean | void;
  handleToggleMedication: (medId: string, doseTime?: string, opts?: ToggleMedicationOptions) => void;
  onCompleteDayTask?: (dayTaskId: string) => void;
  onUpsertDayTask?: (task: DayTask) => void;
  onToggleQuiet?: (opts: { enabled?: boolean; minutes?: number; atMs: number }) => boolean | void;
  onCompleteBlock?: (blockId: string) => void;
  handleSnoozeAlert: (alertItem: PersistentAlertItem, minutes?: number, opts?: { localOnly?: boolean }) => void;
  handleAcknowledgeAudioAlert: (opts?: { occurrenceKey?: string; completeLocal?: () => void }) => void;
  triggerTaskAlert: (title: string, category: TaskSoundCategory, opts?: Record<string, unknown>) => void;
  emitCrossDeviceSync: EmitCrossDeviceSync;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  setSmartChargeAudioActive: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  hydrationLoaded?: boolean;
  soundRepeats?: SoundRepeatMap;
  ringPauseSeconds?: number;
  vibrateSoundFamilies?: readonly AlarmFamily[];
}

export function useAndroidQuickActionsEffect(p: UseAndroidQuickActionsEffectParams): void {
  const latest = useRef(p);
  latest.current = p;
  const processing = useRef(new Set<string>());

  // Keep native alarm paths in sync with ring counts, gap & Alert Slider vibrate policy.
  useEffect(() => {
    const nat = getAndroidBridge();
    if (nat?.setRingPrefs) {
      const gap = Math.min(6, Math.max(1, p.ringPauseSeconds ?? 2));
      for (const [kind, rep] of nativeRingPrefs(p.soundRepeats)) try { nat.setRingPrefs(kind, rep, gap); } catch { /* ignore */ }
    }
    setVibrateSoundFamilies(p.vibrateSoundFamilies ?? DEFAULT_VIBRATE_SOUND_FAMILIES);
  }, [p.soundRepeats, p.ringPauseSeconds, p.vibrateSoundFamilies]);

  useEffect(() => {
    let retryTimer: number | undefined;
    let attempts = 0;
    let disposed = false;
    const effectiveUid = () => latest.current.firebaseUser?.uid || latest.current.authUser?.uid || auth.currentUser?.uid || localStorage.getItem(ACTIVE_UID_STORAGE_KEY) || '';
    const closeAlert = () => {
      stopContinuousAlert(); p.persistentAlertRef.current = null;
      p.setActiveAudioAlert(null); p.setPersistentAlert(null); p.setAlarmRinging(false);
    };
    const retry = () => {
      if (disposed || retryTimer !== undefined || attempts >= 6) return;
      const delayMs = Math.min(4000, 300 * 2 ** attempts++);
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined;
        flushAndroidPendingActions();
      }, delayMs);
    };
    const processAndroidQuickActions = async (raw?: string | null) => {
      if (!raw || raw === '[]' || latest.current.hydrationLoaded === false) return;
      const rows: unknown = JSON.parse(raw);
      if (!Array.isArray(rows)) return;
      for (const item of rows.filter(isQuickAction)) {
        const id = item.actionId;
        const bridge = window.DayRhythmQuickActions;
        if (id && !bridge) { retry(); continue; }
        if (id && processing.current.has(id)) continue;
        if (id) processing.current.add(id);
        try {
          if (!id || !readQuickActionReceipts().includes(id)) {
            if (!await persistQuickAction(item, latest.current)) { if (id) retry(); continue; }
            if (shouldDismissAlarmForQuickAction(item)) {
              const key = item.kind === 'snooze_dismiss' ? undefined : item.occurrenceKey;
              const uid = effectiveUid();
              const ref = { occurrenceKey: key, alertId: item.kind === 'water' ? 'water' : item.medicationId || item.alarmId, doseTime24: item.doseTime24, medicationId: item.medicationId };
              commitAlertDone({ occurrenceKey: key, alertId: ref.alertId, effectiveUid: key ? uid : '', clientId: p.clientIdRef.current, closeUi: () => {
                if (!shouldCloseActive(p.persistentAlertRef.current, { ...ref, occurrenceKey: item.occurrenceKey })) return;
                closeAlert();
              } });
              if (uid) void dismissActiveAlarmInCloud(uid, item.medicationId || 'all', p.clientIdRef.current, item.medicationId ? { medicationId: item.medicationId, doseTime24: item.doseTime24 } : { skipMedications: true });
              p.emitCrossDeviceSync('alarm_dismiss', 'native_action', undefined, ref);
            }
            if (id) localStorage.setItem(QUICK_ACTION_RECEIPT_KEY, JSON.stringify([...readQuickActionReceipts().slice(-255), id]));
          }
          if (id) {
            if (item.kind === 'medication') localStorage.removeItem('dr.quickDose.' + id);
            bridge?.postMessage(JSON.stringify({ actionId: id }));
          }
        } catch { if (id) retry(); }
        finally { if (id) processing.current.delete(id); }
      }
    };

    const flushAndroidPendingActions = () => {
      const androidBridge = getAndroidBridge();
      window.DayRhythmQuickActions?.postMessage(JSON.stringify({ timeZone: p.activeTimeZone }));
      if (p.hydrationLoaded === false || !androidBridge?.consumePendingNativeActions) return;
      try { void processAndroidQuickActions(androidBridge.consumePendingNativeActions()).catch(() => {}); } catch { /* ignore */ }
    };
    flushAndroidPendingActions();
    const onWaterConfirmed = () => p.handleLogWaterCup();
    const onQuickMedConfirm = () => {
      if (p.nextMedicationQuick) p.handleToggleMedication(p.nextMedicationQuick.id, p.nextMedicationQuick.doseTime24, { ensureTaken: true, dateIso: p.nextMedicationQuick.dateIso ?? getDateIsoInTimeZone(p.activeTimeZone) });
      else p.showToast('✓ لا توجد جرعات علاج متبقية اليوم', 'success');
    };
    const onAlertSnoozed = (ev: Event) => {
      const d = (ev as CustomEvent<{
        id?: string; emoji?: string; title?: string; sourceLabel?: string; category?: TaskSoundCategory;
        isHydration?: boolean; medicationId?: string; medicationDoseTime24?: string; minutes?: number; localOnly?: boolean;
        habitId?: string; occurrenceKey?: string; dayTaskId?: string; taskId?: string; taskListId?: string;
        blockId?: string; soundFamily?: string; description?: string;
      }>).detail;
      const alertItem: PersistentAlertItem = {
        id: d?.id || `snooze_${Date.now()}`, emoji: d?.emoji || '🔔', title: d?.title || 'تذكير مؤجّل',
        sourceLabel: d?.sourceLabel || 'إيقاع اليوم', time12h: formatNow12hInTimeZone(p.activeTimeZone, 'ar'),
        category: d?.category || 'general', createdAtMs: Date.now(), durationMs: 60_000,
        isHydration: Boolean(d?.isHydration), medicationId: d?.medicationId || undefined,
        medicationDoseTime24: d?.medicationDoseTime24 || undefined, occurrenceKey: d?.occurrenceKey || undefined,
        habitId: d?.habitId || undefined, dayTaskId: d?.dayTaskId || parseDayTaskAlarmId(d?.occurrenceKey) || undefined,
        taskId: d?.taskId || undefined, taskListId: d?.taskListId || undefined, blockId: d?.blockId || undefined,
        soundFamily: isSoundFamily(d?.soundFamily) ? d.soundFamily : undefined, description: d?.description || undefined,
      };
      p.handleSnoozeAlert(alertItem, d?.minutes || 5, { localOnly: Boolean(d?.localOnly) });
    };
    const onNativeQuickActions = (ev: Event) => {
      attempts = 0;
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string') void processAndroidQuickActions(detail).catch(() => {});
      else flushAndroidPendingActions();
    };
    const onAlertDismissed = (ev: Event) => {
      const detail = (ev as CustomEvent<{ remote?: boolean; occurrenceKey?: string; alertId?: string; action?: string }>).detail;
      const active = p.persistentAlertRef.current;
      const decision = dismissDecision(active, detail);
      if (decision === 'ignore') return;
      const nativeStop = detail?.action === 'win_dismiss' || detail?.action === 'native_dismiss';
      const medAlert = active?.medicationId && !active.isTest && shouldCloseActive(active, detail ?? {}) ? active : undefined;
      const occurrenceKey = medAlert?.occurrenceKey || detail?.occurrenceKey;
      const dateIso = medDateFromAlert({ occurrenceKey, alarmId: medAlert?.id });
      const stopDose = (medAlert && (!detail?.remote || nativeStop)) || (!active && nativeStop && dateIso) ? () =>
        p.handleToggleMedication(medAlert?.medicationId ?? '', medAlert?.medicationDoseTime24, { action: 'skip', occurrenceKey, dateIso }) : undefined;
      if (decision === 'close') {
        if (detail?.occurrenceKey) addDismissedKeys([detail.occurrenceKey]);
        stopDose?.(); stopSmartChargeCompleteAlert(); p.setSmartChargeAudioActive(false); closeAlert();
        return;
      }
      p.handleAcknowledgeAudioAlert(stopDose ? { occurrenceKey: detail?.occurrenceKey, completeLocal: stopDose }
        : detail?.occurrenceKey ? { occurrenceKey: detail.occurrenceKey } : undefined);
    };
    const onNativeAlertFired = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeFiredAlertDetail>).detail;
      if (!detail) return;
      const item = buildUnlockedNativeAlertItem(detail, p.activeTimeZone);
      const occ = item.occurrenceKey;
      if (occ && (isOccurrenceDismissed(occ) || (!detail.repeat && hasFiredInSession(occ)))) return;
      if (occ) markFiredInSession(occ);
      p.setAlarmRinging(true);
      if (p.persistentAlertRef.current || queuedAlertCount() > 0) {
        if (!occ || p.persistentAlertRef.current?.occurrenceKey !== occ) {
          enqueueAlert({ item, isRemoteSignal: true });
          p.setPersistentAlert((prev) => (prev ? { ...prev, queuedCount: queuedAlertCount() } : prev));
        }
        return;
      }
      p.setPersistentAlert(item);
    };
    const onCloudAlertTrigger = (ev: Event) => {
      const detail = (ev as CustomEvent<CloudAlertDetail>).detail;
      if (shouldSuppressRemoteHabitOnAndroid(detail)) return;
      p.setAlarmRinging(true);
      const t = buildCloudAlertTrigger(detail);
      p.triggerTaskAlert(t.badge, t.kind, t.options);
    };
    const onDayTaskComplete = (ev: Event) => {
      const id = (ev as CustomEvent<{ dayTaskId?: string }>).detail?.dayTaskId;
      if (id) p.onCompleteDayTask?.(id);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') { attempts = 0; flushAndroidPendingActions(); }
    };

    const listeners: Record<string, EventListener> = {
      'dayrhythm:water-confirmed': onWaterConfirmed,
      'dayrhythm:quick-med-confirm': onQuickMedConfirm,
      'dayrhythm:alert-snoozed': onAlertSnoozed,
      'dayrhythm:native-quick-actions': onNativeQuickActions,
      'dayrhythm:alert-dismissed': onAlertDismissed,
      [HABIT_REMINDERS_CLEARED_EVENT]: (ev) => closeCompletedHabitAlert((ev as CustomEvent<HabitRemindersCleared>).detail,
        p.persistentAlertRef.current, p.activeTimeZone, effectiveUid(), p.clientIdRef.current, closeAlert),
      'dayrhythm:native-alert-fired': onNativeAlertFired,
      'dayrhythm:cloud-alert-trigger': onCloudAlertTrigger,
      [DAYTASK_COMPLETE_EVENT]: onDayTaskComplete,
    };
    for (const [event, handler] of Object.entries(listeners)) window.addEventListener(event, handler);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      window.clearTimeout(retryTimer);
      for (const [event, handler] of Object.entries(listeners)) window.removeEventListener(event, handler);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.activeTimeZone, p.emitCrossDeviceSync, p.handleAcknowledgeAudioAlert, p.handleLogWaterCup, p.handleSnoozeAlert, p.handleToggleMedication, p.nextMedicationQuick, p.showToast, p.hydrationLoaded]);
}
