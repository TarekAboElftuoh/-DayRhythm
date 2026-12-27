import { removeQueuedAlerts } from './alertQueue';
import { useCallback, useEffect } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  BatteryGuardState,
  PhoneBatteryTelemetry,
  SharedChangelogEntry,
  TaskSoundCategory,
} from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { EmitCrossDeviceSync } from '../types/appTypes';
import { publishPhoneBatteryTelemetry } from '../firebase/rhythmSubscriptions';
import type { AppSyncSettings } from '../firebase/typesAndDefaults';
import { playBatteryFullSignature, playSoftChime, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { formatNow12hInTimeZone } from '../engines/prayerEngine';
import { stopNativeAlerts } from '../utils/deviceHelpers';

export interface UseBatteryGuardHandlersParams {
  activeTimeZone: string;
  firebaseUser: User | null;
  batteryGuard: BatteryGuardState;
  smartChargeAudioActive: boolean;
  appSettingsRef: React.MutableRefObject<AppSyncSettings>;
  phoneChargeLimitRef: React.MutableRefObject<number>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  setBatteryGuard: React.Dispatch<React.SetStateAction<BatteryGuardState>>;
  setSmartChargeAudioActive: React.Dispatch<React.SetStateAction<boolean>>;
  setPhoneChargeAlertDismissed: React.Dispatch<React.SetStateAction<boolean>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setPhoneBattery: React.Dispatch<React.SetStateAction<PhoneBatteryTelemetry | null>>;
  updateAppSettings: (patch: Partial<AppSyncSettings>) => void;
  triggerTaskAlert: (title: string, category: TaskSoundCategory, opts?: Record<string, unknown>) => void;
  emitCrossDeviceSync: EmitCrossDeviceSync;
  appendChangelog: (device: SharedChangelogEntry['device'], noteAr: string, noteEn: string) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useBatteryGuardHandlers(p: UseBatteryGuardHandlersParams) {
  const handleTriggerRing = useCallback(() => {
    p.setAlarmRinging(true);
    p.triggerTaskAlert('🔔', 'general', {
      privacyEmoji: '🔔',
      displayTitle: 'اختبار تنبيه متزامن (الهاتف ↔ الحاسوب)',
      description: 'اضغط «تم» لإيقاف التنبيه على جميع أجهزتك',
      sourceLabel: 'مزامنة فورية (Wi-Fi / بيانات الهاتف)',
      bypassSanctuary: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.triggerTaskAlert]);

  const handleSimulateCharge90 = () => {
    if (p.batteryGuard.bypassChargingLimitPct !== null) {
      p.showToast(`تنبيه الشحن معطّل أثناء الشحن التجاوزي (${p.batteryGuard.bypassChargingLimitPct}%)`);
      return;
    }
    p.setBatteryGuard((prev) => ({
      ...prev, levelPct: 90, cableConnected: true, pcAlertActive: true, autoSilencedByDisconnect: false, bedtimeGuardTriggered: false,
    }));
    playSoftChime('focus_done');
  };

  const handleSimulatePowerDisconnect = () => {
    p.setBatteryGuard((prev) => ({ ...prev, cableConnected: false, pcAlertActive: false, autoSilencedByDisconnect: true }));
    p.showToast('فُصل الشاحن وتوقف التنبيه على الحاسوب');
  };

  const handleSimulateBedtimeLowBattery = () => {
    p.setBatteryGuard((prev) => ({
      ...prev, levelPct: 22, cableConnected: false, pcAlertActive: false,
      autoSilencedByDisconnect: false, bedtimeGuardTriggered: true, eveningTimeSimMin: 20 * 60 + 45,
    }));
    p.showToast('البطارية 22%، اشحن الهاتف قبل 9:15 م', 'warning');
  };

  const handleToggleBypassCharging = (limit: number | null) => {
    const clamped = limit === null ? null : Math.max(60, Math.min(100, Math.round(limit)));
    const guardVal: 80 | 90 | null = clamped === null ? null : clamped <= 80 ? 80 : 90;
    p.setBatteryGuard((prev) => ({
      ...prev, bypassChargingLimitPct: guardVal, pcAlertActive: guardVal !== null ? false : prev.pcAlertActive,
    }));
    try { localStorage.setItem('dayrhythm_bypass_limit_v1', clamped === null ? 'off' : String(clamped)); } catch { /* ignore */ }
    if (clamped !== null) p.updateAppSettings({ phoneChargeLimitPct: clamped });
    p.showToast(
      clamped === null
        ? 'عاد الشحن العادي'
        : `فُعّل الشحن التجاوزي عند ${clamped}%`
    );
  };

  const handleSimulateWindowsWake = () => {
    const ts = formatNow12hInTimeZone(p.activeTimeZone, 'ar');
    p.appendChangelog('Web/PC', `استئناف العمل بعد السكون (${ts})`, `Win32 Sleep/Wake recovery (${ts})`);
    p.showToast('أُعيدت جدولة المنبهات والمزامنة بعد السكون');
    return `PBT_APMRESUMEAUTOMATIC (${ts}) — تم تحديث المنبهات وجدول اليوم`;
  };

  const handleStopSmartChargeAlert = useCallback(() => {
    stopSmartChargeCompleteAlert();
    stopNativeAlerts('charge');
    p.setSmartChargeAudioActive(false);
    p.setPhoneChargeAlertDismissed(true);
    removeQueuedAlerts((i) => i.id.startsWith('charge_'));
    p.setPersistentAlert((prev) => (prev?.id.startsWith('charge_') ? null : prev));
    p.emitCrossDeviceSync('alarm_dismiss', 'charge_dismiss', undefined, { alertId: 'charge' });
    p.showToast('كُتم التنبيه على جميع أجهزتك حتى دورة الشحن التالية', 'success');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.emitCrossDeviceSync, p.showToast]);

  const handleToggleSmartChargeKeepUntilUnplugged = useCallback(() => {
    const next = !p.appSettingsRef.current.smartChargeKeepUntilUnplugged;
    p.showToast(
      next
        ? 'يستمر التنبيه حتى تفصل الشاحن أو توقفه يدويًا'
        : 'يتوقف تنبيه الشحن تلقائيًا بعد دقيقتين'
    );
    p.updateAppSettings({ smartChargeKeepUntilUnplugged: next });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.showToast, p.updateAppSettings]);

  const handleToggleSmartChargeAlertEnabled = useCallback(() => {
    const next = !p.appSettingsRef.current.smartChargeAlertEnabled;
    if (!next) {
      stopSmartChargeCompleteAlert();
      p.setSmartChargeAudioActive(false);
    }
    p.showToast(
      next
        ? `فُعّل تنبيه الشحن عند ${p.appSettingsRef.current.phoneChargeLimitPct}%`
        : 'أُوقف تنبيه الشحن الصوتي'
    );
    p.updateAppSettings({ smartChargeAlertEnabled: next });
    p.setPhoneBattery((prev) => {
      if (!prev) return prev;
      const updated: PhoneBatteryTelemetry = {
        ...prev, chargeLimitPct: p.appSettingsRef.current.phoneChargeLimitPct, updatedAtMs: Date.now(),
      };
      if (p.firebaseUser?.uid && p.firebaseUser.emailVerified) {
        void publishPhoneBatteryTelemetry(p.firebaseUser.uid, updated).catch(() => {});
      }
      return updated;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.firebaseUser?.uid, p.firebaseUser?.emailVerified, p.showToast, p.updateAppSettings]);

  const handleTestSmartChargeAlert = useCallback(() => {
    if (p.smartChargeAudioActive) {
      handleStopSmartChargeAlert();
      return;
    }
    playBatteryFullSignature();
    p.showToast(`اختبار نغمة تنبيه الشحن عند ${p.phoneChargeLimitRef.current}%`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.smartChargeAudioActive, handleStopSmartChargeAlert, p.showToast]);

  useEffect(() => () => { stopSmartChargeCompleteAlert(); }, []);

  return {
    handleTriggerRing, handleSimulateCharge90, handleSimulatePowerDisconnect,
    handleSimulateBedtimeLowBattery, handleToggleBypassCharging, handleSimulateWindowsWake,
    handleStopSmartChargeAlert, handleToggleSmartChargeKeepUntilUnplugged,
    handleToggleSmartChargeAlertEnabled, handleTestSmartChargeAlert,
  };
}
