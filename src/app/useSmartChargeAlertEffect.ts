import { useEffect, useRef } from 'react';
import type React from 'react';
import type { ActiveSanctuaryState, PhoneBatteryTelemetry, QuietModeType } from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { startSmartChargeCompleteAlert, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { getAndroidBridge, getWindowsWebView } from '../services/nativeBridgeTypes';
import { formatNow12hInTimeZone } from '../engines/prayerEngine';
import type { ActiveAlertRef } from './alertMatch';
import { enqueueAlert, queuedAlertCount, removeQueuedAlerts } from './alertQueue';
import { buildChargeNativeAlert } from './bridgePayloads';

export interface UseSmartChargeAlertEffectParams {
  activeTimeZone: string;
  phoneBattery: PhoneBatteryTelemetry | null;
  phoneChargeLimitPct?: number;
  smartChargeAlertEnabled: boolean;
  smartChargeKeepUntilUnplugged: boolean;
  smartChargeAudioActive: boolean;
  quietMode: QuietModeType;
  activeSanctuary: ActiveSanctuaryState;
  phoneChargeNotifiedCycleRef: React.MutableRefObject<boolean>;
  persistentAlertRef: React.RefObject<ActiveAlertRef | null>;
  setSmartChargeAudioActive: React.Dispatch<React.SetStateAction<boolean>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setPhoneChargeAlertDismissed: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useSmartChargeAlertEffect(p: UseSmartChargeAlertEffectParams): void {
  const showedSuppressedToastRef = useRef(false);

  useEffect(() => {
    if (!p.phoneBattery) return;
    const activeLimitPct = p.phoneChargeLimitPct ?? p.phoneBattery.chargeLimitPct;

    if (!p.phoneBattery.charging || p.phoneBattery.levelPct < activeLimitPct - 2) {
      if (p.phoneChargeNotifiedCycleRef.current || p.smartChargeAudioActive) {
        stopSmartChargeCompleteAlert();
        p.setSmartChargeAudioActive(false);
        removeQueuedAlerts((i) => i.id.startsWith('charge_'));
        p.setPersistentAlert((prev) => (prev?.id.startsWith('charge_') ? null : prev));
      }
      p.phoneChargeNotifiedCycleRef.current = false;
      showedSuppressedToastRef.current = false;
      p.setPhoneChargeAlertDismissed(false);
      return;
    }

    const silenced = p.quietMode === 'silent_all' || p.activeSanctuary.type !== 'none';
    // Silence starting mid-loop stops the ringing and any queued charge card.
    if (silenced && p.smartChargeAudioActive) {
      stopSmartChargeCompleteAlert();
      p.setSmartChargeAudioActive(false);
      removeQueuedAlerts((i) => i.id.startsWith('charge_'));
    }

    if (
      p.smartChargeAlertEnabled &&
      p.phoneBattery.charging &&
      p.phoneBattery.levelPct >= activeLimitPct &&
      !p.phoneChargeNotifiedCycleRef.current
    ) {
      const battery = p.phoneBattery;
      if (silenced) {
        if (!showedSuppressedToastRef.current) {
          showedSuppressedToastRef.current = true;
          p.showToast(`🔋 اكتمل شحن ${battery.deviceLabel || 'الموبايل'} (${battery.levelPct}%)`);
        }
        return;
      }
      p.phoneChargeNotifiedCycleRef.current = true;
      p.setPhoneChargeAlertDismissed(false);

      const isAndroidNative = Boolean(getAndroidBridge());
      const showChargePopupAndNotify = () => {
        const currentTime12 = formatNow12hInTimeZone(p.activeTimeZone, 'ar');
        const item: PersistentAlertItem = {
          id: `charge_${Date.now().toString(36)}`,
          emoji: '🔋',
          title: `وصل شحن ${battery.deviceLabel || 'الموبايل'} إلى ${battery.levelPct}% — افصل الشاحن الآن`,
          sourceLabel: p.smartChargeKeepUntilUnplugged
            ? 'تنبيه الشحن · يرن دقيقة كل 5 دقائق حتى الفصل'
            : 'التنبيه الذكي لاكتمال الشحن',
          time12h: currentTime12,
          category: 'general',
          createdAtMs: Date.now(),
          durationMs: 60_000,
          isContinuous: true,
        };

        const present = (next: PersistentAlertItem) => {
          p.setPersistentAlert(next);
          try {
            getWindowsWebView()?.postMessage?.(JSON.stringify(buildChargeNativeAlert(next)));
          } catch { /* ignore */ }
        };

        // Never replace another card: wait behind it.
        const active = p.persistentAlertRef.current;
        if (active && !active.id.startsWith('charge_')) {
          enqueueAlert({ item, present });
          p.setPersistentAlert((prev) => (prev ? { ...prev, queuedCount: queuedAlertCount() } : prev));
          return;
        }
        present(item);
      };

      if (!isAndroidNative) {
        const audioResult = startSmartChargeCompleteAlert({
          sanctuary: p.activeSanctuary,
          keepRingingUntilUnplugged: p.smartChargeKeepUntilUnplugged,
          onCycleRestart: showChargePopupAndNotify,
          onAutoStop: () => p.setSmartChargeAudioActive(false),
        });
        if (audioResult.playedAudio) p.setSmartChargeAudioActive(true);
      }

      showChargePopupAndNotify();

      p.showToast(
        `🔋 التنبيه الذكي: وصل شحن ${battery.deviceLabel || 'الموبايل'} إلى ${battery.levelPct}% (الحد ${battery.chargeLimitPct}%)`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    p.activeTimeZone,
    p.phoneBattery,
    p.phoneChargeLimitPct,
    p.smartChargeAlertEnabled,
    p.smartChargeKeepUntilUnplugged,
    p.smartChargeAudioActive,
    p.quietMode,
    p.activeSanctuary,
    p.showToast,
  ]);
}
