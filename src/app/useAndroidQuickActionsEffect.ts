import { useEffect } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type { TaskSoundCategory } from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { EmitCrossDeviceSync } from '../types/appTypes';
import { auth } from '../firebase';
import { dismissActiveAlarmInCloud, setCloudAlertSession } from '../services/cloudStateService';
import { stopContinuousAlert, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { formatNow12hInTimeZone } from '../engines/prayerEngine';
import { resolveSoundFamily } from '../engines/audio/soundRegistry';
import { ACTIVE_UID_STORAGE_KEY } from '../utils/appHelpers';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { commitAlertDone } from './commitAlertDone';

export interface UseAndroidQuickActionsEffectParams {
  activeTimeZone: string;
  firebaseUser: User | null;
  authUser: User | null;
  nextMedicationQuick: { id: string; name: string; doseTime24?: string; timeLabel?: string } | null;
  clientIdRef: React.MutableRefObject<string>;
  handleLogWaterCup: (opts?: { fromRemote?: boolean; waterOpId?: string; dateKey?: string }) => void;
  handleToggleMedication: (medId: string, doseTime?: string, opts?: { fromRemote?: boolean }) => void;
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
  waterRepeat?: number | 'continuous';
  ringPauseSeconds?: number;
}

export function useAndroidQuickActionsEffect(p: UseAndroidQuickActionsEffectParams): void {
  // Keep the native water alarm path in sync with the configured ring count + gap (works while app is closed).
  useEffect(() => {
    const nat = (window as Window & { DayRhythmNative?: { setRingPrefs?: (k: string, r: number, g: number) => void } }).DayRhythmNative;
    if (!nat?.setRingPrefs) return;
    const rep = p.waterRepeat === undefined || p.waterRepeat === 'continuous' ? 0 : Number(p.waterRepeat) || 1;
    try { nat.setRingPrefs('water', rep, Math.min(6, Math.max(1, p.ringPauseSeconds ?? 2))); } catch { /* ignore */ }
  }, [p.waterRepeat, p.ringPauseSeconds]);

  useEffect(() => {
    const processAndroidQuickActions = (rawJson?: string | null) => {
      if (!rawJson || rawJson === '[]') return;
      try {
        const items = JSON.parse(rawJson) as Array<{ kind?: string; alarmId?: string; occurrenceKey?: string; habitId?: string; medicationId?: string; doseTime24?: string; waterOpId?: string; hydrationDateKey?: string }>;
        if (!Array.isArray(items) || items.length === 0) return;
        const effectiveUid = p.firebaseUser?.uid || p.authUser?.uid || auth.currentUser?.uid || localStorage.getItem(ACTIVE_UID_STORAGE_KEY) || '';
        let lastKey: string | undefined;
        for (const item of items) {
          const completeLocal = () => {
            // Fused sun-habit card "تم" (native): complete that habit for today.
            if (item.habitId && item.kind !== 'snooze_dismiss') window.dispatchEvent(new CustomEvent('dayrhythm:habit-complete-today', { detail: { habitId: item.habitId } }));
            else if (item.kind === 'water') p.handleLogWaterCup({ waterOpId: item.waterOpId || undefined });
            else if (item.kind === 'medication' && item.medicationId) p.handleToggleMedication(item.medicationId, item.doseTime24 || undefined);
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
        stopContinuousAlert();
        p.setActiveAudioAlert(null);
        p.setPersistentAlert(null);
        p.setAlarmRinging(false);
        if (effectiveUid) {
          void setCloudAlertSession(effectiveUid, { status: 'dismissed', alertId: 'all', occurrenceKey: lastKey, dismissedBy: p.clientIdRef.current, dismissedAtMs: Date.now() });
          void dismissActiveAlarmInCloud(effectiveUid, 'all', p.clientIdRef.current);
        }
        p.emitCrossDeviceSync('alarm_dismiss', 'native_action');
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
      const detail = (ev as CustomEvent<{ medicationId?: string; doseTime24?: string }>).detail;
      if (detail?.medicationId) {
        p.handleToggleMedication(detail.medicationId, detail.doseTime24 || undefined);
        return;
      }
      stopContinuousAlert();
      stopNativeAlerts();
      p.setActiveAudioAlert(null);
      p.setPersistentAlert(null);
      p.setAlarmRinging(false);
      p.emitCrossDeviceSync('alarm_dismiss', 'med_confirmed', undefined, { alertId: 'medication' });
    };
    const onQuickMedConfirm = () => {
      if (p.nextMedicationQuick) p.handleToggleMedication(p.nextMedicationQuick.id, p.nextMedicationQuick.doseTime24);
      else p.showToast('✓ لا توجد جرعات علاج متبقية اليوم', 'success');
    };
    const onAlertSnoozed = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        id?: string; emoji?: string; title?: string; sourceLabel?: string; category?: TaskSoundCategory;
        isHydration?: boolean; medicationId?: string; medicationDoseTime24?: string; minutes?: number; localOnly?: boolean;
        secondaryEmoji?: string; primaryColorHex?: string; secondaryColorHex?: string; fusedDescriptionAr?: string; habitId?: string;
      }>).detail;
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
        description: detail?.habitId ? detail.fusedDescriptionAr || undefined : undefined,
      };
      p.handleSnoozeAlert(alertItem, detail?.minutes || 5, { localOnly: Boolean(detail?.localOnly) });
    };
    const onNativeQuickActions = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string') processAndroidQuickActions(detail);
      else flushAndroidPendingActions();
    };
    const onAlertDismissed = (ev: Event) => {
      const detail = (ev as CustomEvent<{ remote?: boolean; snooze?: boolean; occurrenceKey?: string }>).detail;
      if (detail?.remote) {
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
      const detail = (ev as CustomEvent<{
        title?: string; body?: string; kind?: TaskSoundCategory; emoji?: string;
        privacyEmoji?: string; sourceLabel?: string; blockId?: string; occurrenceKey?: string; bypassSanctuary?: boolean; action?: string;
      }>).detail;
      p.setAlarmRinging(true);
      const badge = detail?.privacyEmoji || detail?.emoji || '🔔';
      p.triggerTaskAlert(badge, detail?.kind || 'general', {
        privacyEmoji: badge,
        displayTitle: detail?.title || 'تنبيه متزامن',
        description: detail?.body,
        sourceLabel: detail?.sourceLabel || 'مزامنة فورية بين أجهزتك',
        blockId: detail?.blockId,
        occurrenceKey: detail?.occurrenceKey,
        isRemoteSignal: true,
        bypassSanctuary: Boolean(detail?.bypassSanctuary || detail?.action === 'test_ring'),
      });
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
    return () => {
      window.removeEventListener('dayrhythm:water-confirmed', onWaterConfirmed);
      window.removeEventListener('dayrhythm:medication-confirmed', onMedicationConfirmed);
      window.removeEventListener('dayrhythm:quick-med-confirm', onQuickMedConfirm);
      window.removeEventListener('dayrhythm:alert-snoozed', onAlertSnoozed);
      window.removeEventListener('dayrhythm:native-quick-actions', onNativeQuickActions);
      window.removeEventListener('dayrhythm:alert-dismissed', onAlertDismissed);
      window.removeEventListener('dayrhythm:cloud-alert-trigger', onCloudAlertTrigger);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.activeTimeZone, p.emitCrossDeviceSync, p.handleAcknowledgeAudioAlert, p.handleLogWaterCup, p.handleSnoozeAlert, p.handleToggleMedication, p.nextMedicationQuick, p.showToast, p.hydrationLoaded]);
}
