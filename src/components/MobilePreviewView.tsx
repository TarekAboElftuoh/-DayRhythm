import { DEFAULT_TZ } from '../engines/prayer/defaultTimeZone';
import React, { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { BellRing, CircleCheck, Cloud } from 'lucide-react';
import { AndroidPermissionsCard } from './AndroidPermissionsCard';
import { GlassAccordion } from './ui/GlassAccordion';
import {
  type AndroidPermissionsStatus,
  getAndroidPermissionsStatus,
  isAndroidNative,
} from '../services/androidPermissions';
import { useSyncStatus } from '../app/stores/syncStatusStore';
import type { MobilePreviewViewProps } from './mobile/types';
import { LiveAlertsSection } from './mobile/LiveAlertsSection';
import { PhoneAlertSliderCard } from './mobile/PhoneAlertSliderCard';
import { PhoneVoiceAlarmCard } from './mobile/PhoneVoiceAlarmCard';
import { PhoneChargingCard, PhoneGpsCard } from './mobile/GpsAndHardwareSection';
import { PhoneWidgetsCard } from './mobile/PhoneWidgetsCard';
import { PhoneShieldCard } from './mobile/PhoneShieldCard';
import { PhoneSystemCard } from './mobile/PhoneSystemCard';

function hasMissingAndroidPermission(perms: AndroidPermissionsStatus | null): boolean {
  if (!perms) return false;
  const promotedOk = perms.promotedAlerts ?? perms.notifications;
  return !(
    perms.notifications &&
    perms.exactAlarm &&
    perms.batteryOptimization &&
    perms.fullScreenIntent &&
    perms.dndPolicy &&
    perms.location &&
    promotedOk
  );
}

function formatEtaMinutesAr(minutes: number): string {
  if (minutes === 1) return 'متبقي ~دقيقة';
  if (minutes === 2) return 'متبقي ~دقيقتين';
  return minutes >= 3 && minutes <= 10
    ? `متبقي ~${minutes} دقائق`
    : `متبقي ~${minutes} دقيقة`;
}

export const MobilePreviewView: React.FC<MobilePreviewViewProps> = ({
  quietMode,
  batteryGuard,
  onToggleBypassCharging,
  hasShakeUndoActive,
  onTriggerShakeUndo,
  alarmRinging,
  onTriggerRing,
  onDismissTwoWay,
  deviceSettings,
  onUpdateDeviceSettings,
  vibrateSoundFamilies,
  onChangeVibrateFamilies,
  activeLocation,
  onRefreshGps,
  gpsSyncing = false,
  phoneBattery,
  phoneChargeLimitPct = 90,
  onUpdatePhoneChargeLimit,
  smartChargeAlertEnabled = true,
  onToggleSmartChargeAlertEnabled,
  bedtimeMin = 23 * 60,
  wakeMin = 7 * 60,
  timeZone = DEFAULT_TZ,
  onCheckAppUpdates,
  isCheckingUpdates = false,
  availableUpdate = null,
}) => {
  const isAndroid = isAndroidNative();
  const isSynced = useSyncStatus((s) => s.isSynced);
  const [androidPerms, setAndroidPerms] = useState<AndroidPermissionsStatus | null>(() =>
    getAndroidPermissionsStatus(),
  );

  useEffect(() => {
    if (!isAndroid) return;
    const syncPerms = () => setAndroidPerms(getAndroidPermissionsStatus());
    syncPerms();
    const onVis = () => {
      if (document.visibilityState === 'visible') syncPerms();
    };
    window.addEventListener('dayrhythm:permissions-changed', syncPerms);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('dayrhythm:permissions-changed', syncPerms);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isAndroid]);

  const persistentEnabled = deviceSettings.persistentCountdownNotif ?? true;
  const alwaysOn = Boolean(deviceSettings.liveAlertsAlwaysOn);
  const showChargingPill = deviceSettings.liveAlertsShowCharging ?? true;
  const batteryEtaMin = phoneBattery?.chargeTimeRemainingMin;
  const batteryEtaText =
    phoneBattery?.charging && typeof batteryEtaMin === 'number' && batteryEtaMin > 0
      ? formatEtaMinutesAr(batteryEtaMin)
      : phoneBattery?.charging
        ? 'قيد الشحن الآن'
        : 'غير موصول بالشاحن';
  const promotedGranted = androidPerms
    ? Boolean(androidPerms.promotedAlerts ?? androidPerms.notifications)
    : null;
  const permissionsMissing = isAndroid && hasMissingAndroidPermission(androidPerms);

  return (
    <div dir="rtl" className="mx-auto max-w-[1040px] px-[28px] sm:px-6 py-4 sm:py-6 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-locked)]">
        <div>
          <h1 className="text-lg font-semibold text-ink">إعدادات الهاتف</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            التحكم في <bdi dir="ltr">Live Alerts</bdi>، زر التنبيه، الشحن، الأدوات المصغّرة ومزامنة <bdi dir="ltr">GPS</bdi>
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <Cloud
            strokeWidth={1.75}
            className={`w-4 h-4 ${isSynced ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)]'}`}
            aria-hidden="true"
          />
          <span>{isSynced ? 'متزامن مع الكمبيوتر' : 'غير متصل'}</span>
        </div>
      </header>

      <AnimatePresence>
        {alarmRinging && (
          <m.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="rounded-2xl border border-[#4ADE80]/35 bg-[color-mix(in_srgb,#4ADE80_10%,var(--bg-canvas))] sun:bg-[#4ADE80]/10 p-4 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--dr-success)] sun:text-emerald-700">
              <BellRing strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>يوجد تنبيه نشط الآن</span>
            </div>
            <button
              type="button"
              onClick={onDismissTwoWay}
              className="dr-press min-h-[44px] px-4 rounded-xl bg-[var(--dr-success)] text-on-accent sun:bg-emerald-700 text-xs font-semibold hover:bg-emerald-300 sun:hover:bg-emerald-800 flex items-center gap-2 cursor-pointer"
            >
              <CircleCheck strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>إيقاف التنبيه على الجهازين</span>
            </button>
          </m.div>
        )}
      </AnimatePresence>

      {permissionsMissing && <AndroidPermissionsCard />}

      <LiveAlertsSection
        deviceSettings={deviceSettings}
        onUpdateDeviceSettings={onUpdateDeviceSettings}
        isAndroid={isAndroid}
        promotedGranted={promotedGranted}
        alwaysOn={alwaysOn}
        showChargingPill={showChargingPill}
        persistentEnabled={persistentEnabled}
      />

      {isAndroid && (
        <PhoneAlertSliderCard
          deviceSettings={deviceSettings}
          onUpdateDeviceSettings={onUpdateDeviceSettings}
          vibrateSoundFamilies={vibrateSoundFamilies}
          onChangeVibrateFamilies={onChangeVibrateFamilies}
        />
      )}

      {isAndroid && <PhoneVoiceAlarmCard />}

      <PhoneChargingCard
        quietMode={quietMode}
        phoneBattery={phoneBattery}
        batteryEtaText={batteryEtaText}
        phoneChargeLimitPct={phoneChargeLimitPct}
        onUpdatePhoneChargeLimit={onUpdatePhoneChargeLimit}
        smartChargeAlertEnabled={smartChargeAlertEnabled}
        onToggleSmartChargeAlertEnabled={onToggleSmartChargeAlertEnabled}
        batteryGuard={batteryGuard}
        onToggleBypassCharging={onToggleBypassCharging}
        onTriggerRing={onTriggerRing}
        hasShakeUndoActive={hasShakeUndoActive}
        onTriggerShakeUndo={onTriggerShakeUndo}
      />

      {isAndroid && <PhoneWidgetsCard />}

      {isAndroid && (
        <PhoneShieldCard
          bedtimeMin={bedtimeMin}
          wakeMin={wakeMin}
          timeZone={timeZone}
        />
      )}

      <PhoneGpsCard
        activeLocation={activeLocation}
        onRefreshGps={onRefreshGps}
        gpsSyncing={gpsSyncing}
      />

      <PhoneSystemCard
        onCheckAppUpdates={onCheckAppUpdates}
        isCheckingUpdates={isCheckingUpdates}
        availableUpdate={availableUpdate}
      />

      {isAndroid && !permissionsMissing && (
        <GlassAccordion
          title="كل الصلاحيات مفعّلة"
          icon={<CircleCheck strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-success)]" aria-hidden="true" />}
        >
          <AndroidPermissionsCard />
        </GlassAccordion>
      )}
    </div>
  );
};
