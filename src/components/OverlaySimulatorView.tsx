import React, { useEffect, useState } from 'react';
import { BatteryCharging, Cloud } from 'lucide-react';
import { getWindowsWebView } from '../services/nativeBridgeTypes';
import type { CapsuleOrientation, CapsuleSize } from '../types/dayrhythm';
import type { CapsulePrefs } from './FloatingPiPCapsule';
import { subscribeCapsuleVisibility } from './pip/capsuleVisibility';
import { AlertsSyncCard } from './overlay/AlertsSyncCard';
import { CapsulePreview } from './overlay/CapsulePreview';
import { CapsuleSettingsCard } from './overlay/CapsuleSettingsCard';
import { PcShieldGroup } from './overlay/PcShieldGroup';
import { PcSystemGroup } from './overlay/PcSystemGroup';
import { formatEtaAr, type OverlaySimulatorViewProps } from './overlay/types';
import { useWindowsPrefs } from './overlay/useWindowsPrefs';

export const OverlaySimulatorView: React.FC<OverlaySimulatorViewProps> = ({
  quietMode,
  stealthAudioOnly,
  onToggleStealthAudioOnly,
  alarmRinging,
  onTriggerRing,
  onDismissTwoWay,
  phoneBattery,
  capsulePrefs = { orientation: 'horizontal', size: 'md' },
  onChangeCapsulePrefs,
  firestoreSynced = false,
  bedtimeMin = 23 * 60,
  wakeMin = 7 * 60,
  timeZone = 'Africa/Cairo',
  nowTickMin = 0,
  onCheckAppUpdates,
  isCheckingUpdates = false,
  availableUpdate = null,
}) => {
  const isNativeWindowsExe = Boolean(getWindowsWebView()?.postMessage);
  const { prefs: winPrefs, setPref: setWinPref } = useWindowsPrefs(isNativeWindowsExe);
  const [capsuleHidden, setCapsuleHidden] = useState(false);

  useEffect(() => subscribeCapsuleVisibility((visible) => setCapsuleHidden(!visible)), []);

  const batteryFresh = Boolean(
    phoneBattery && Date.now() - phoneBattery.updatedAtMs < 45 * 60_000,
  );
  const batteryEta =
    batteryFresh && phoneBattery?.charging ? formatEtaAr(phoneBattery.chargeTimeRemainingMin) : '';

  const updateCapsule = (patch: Partial<CapsulePrefs>) => {
    onChangeCapsulePrefs?.({
      ...capsulePrefs,
      ...patch,
      orientation: (patch.orientation ?? capsulePrefs.orientation) as CapsuleOrientation,
      size: (patch.size ?? capsulePrefs.size) as CapsuleSize,
    });
  };

  return (
    <div dir="rtl" className="mx-auto max-w-[1040px] px-3 sm:px-6 py-4 sm:py-6 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-locked)]">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">وضع الكمبيوتر</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            إعدادات الكبسولة العائمة، التنبيهات، درع الشاشة والتحديثات
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-2">
            <Cloud
              strokeWidth={1.75}
              className={`h-4 w-4 ${firestoreSynced ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)]'}`}
              aria-hidden="true"
            />
            <span>{firestoreSynced ? 'متزامن مع الهاتف' : 'غير متزامن'}</span>
          </span>
          {batteryFresh && phoneBattery && (
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true">·</span>
              <BatteryCharging strokeWidth={1.75} className="h-4 w-4 text-[var(--dr-aqua)]" aria-hidden="true" />
              <span>بطارية الهاتف</span>
              <bdi dir="ltr" className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                {phoneBattery.levelPct}%
              </bdi>
              {batteryEta && <span>({batteryEta})</span>}
            </span>
          )}
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-2 items-start">
        <div className="space-y-4">
          <section className="glass-card rounded-2xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] p-4 space-y-3">
            <CapsulePreview
              orientation={capsulePrefs.orientation}
              size={capsulePrefs.size}
              shimmerEnabled={winPrefs.capsuleShimmer ?? true}
            />
          </section>

          <CapsuleSettingsCard
            isNativeWindowsExe={isNativeWindowsExe}
            capsulePrefs={capsulePrefs}
            updateCapsule={updateCapsule}
            winPrefs={winPrefs}
            setWinPref={setWinPref}
            capsuleHidden={capsuleHidden}
          />

          <PcShieldGroup
            bedtimeMin={bedtimeMin}
            wakeMin={wakeMin}
            timeZone={timeZone}
            nowTickMin={nowTickMin}
            isNativeWindowsExe={isNativeWindowsExe}
          />
        </div>

        <div className="space-y-4">
          <AlertsSyncCard
            capsulePrefs={capsulePrefs}
            updateCapsule={updateCapsule}
            quietMode={quietMode}
            stealthAudioOnly={stealthAudioOnly}
            onToggleStealthAudioOnly={onToggleStealthAudioOnly}
            secondaryAlerts={winPrefs.secondaryAlerts}
            onToggleSecondaryAlerts={(enabled) => setWinPref('secondaryAlerts', enabled)}
            alarmRinging={alarmRinging}
            onTriggerRing={onTriggerRing}
            onDismissTwoWay={onDismissTwoWay}
          />

          <PcSystemGroup
            isNativeWindowsExe={isNativeWindowsExe}
            autoLaunch={winPrefs.autoLaunch ?? true}
            onToggleAutoLaunch={(enabled) => setWinPref('autoLaunch', enabled)}
            onCheckAppUpdates={onCheckAppUpdates}
            isCheckingUpdates={isCheckingUpdates}
            availableUpdate={availableUpdate}
          />
        </div>
      </div>
    </div>
  );
};
