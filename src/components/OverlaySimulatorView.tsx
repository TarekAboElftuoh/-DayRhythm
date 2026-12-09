import React, { useEffect, useState } from 'react';
import { getWindowsWebView } from '../services/nativeBridgeTypes';
import { Cloud } from 'lucide-react';
import {
  BatteryGuardState,
  CapsuleOrientation,
  CapsuleSize,
  GeoLocation,
  PhoneBatteryTelemetry,
  ScheduleBlock,
} from '../types/dayrhythm';
import { CapsulePrefs } from './FloatingPiPCapsule';

import { formatEtaAr, type OverlaySimulatorViewProps } from './overlay/types';
import { CapsuleSettingsCard } from './overlay/CapsuleSettingsCard';
import { subscribeCapsuleVisibility } from './pip/capsuleVisibility';
import { AlertsSyncCard } from './overlay/AlertsSyncCard';
import { BatteryTelemetryCard } from './overlay/BatteryTelemetryCard';

export const OverlaySimulatorView: React.FC<OverlaySimulatorViewProps> = ({
  quietMode,
  stealthAudioOnly,
  onToggleStealthAudioOnly,
  alarmRinging,
  onTriggerRing,
  onDismissTwoWay,
  phoneBattery,
  phoneChargeLimitPct,
  onChangeChargeLimit,
  capsulePrefs = { orientation: 'horizontal', size: 'md' },
  onChangeCapsulePrefs,
  activeLocation,
  firestoreSynced = false,
}) => {
  const webviewBridge = getWindowsWebView();
  const isNativeWindowsExe = Boolean(webviewBridge?.postMessage);
  const [capsuleHidden, setCapsuleHidden] = useState(false);
  useEffect(() => subscribeCapsuleVisibility((visible) => setCapsuleHidden(!visible)), []);

  const batteryFresh = Boolean(
    phoneBattery && Date.now() - phoneBattery.updatedAtMs < 45 * 60_000
  );
  const batteryEtaLabel =
    batteryFresh && phoneBattery?.charging
      ? formatEtaAr(phoneBattery.chargeTimeRemainingMin)
      : '';
  const batteryAtLimit = Boolean(
    batteryFresh &&
      phoneBattery?.charging &&
      phoneBattery.levelPct >= phoneChargeLimitPct
  );

  const updateCapsule = (patch: Partial<CapsulePrefs>) => {
    onChangeCapsulePrefs?.({
      ...capsulePrefs,
      ...patch,
      orientation: (patch.orientation ?? capsulePrefs.orientation) as CapsuleOrientation,
      size: (patch.size ?? capsulePrefs.size) as CapsuleSize,
    });
  };

  return (
    <div className="mx-auto max-w-[1040px] px-4 sm:px-6 py-6 space-y-5">
      {/* Clean Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
        <div>
          <h1 className="text-lg font-bold text-white">وضع الكمبيوتر</h1>
          <p className="text-xs text-zinc-400 mt-1">
            التحكم المباشر في كبسولة سطح المكتب، بطارية الهاتف، والتزامن اللحظي للتنبيهات
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <Cloud strokeWidth={1.75}
            className={`w-4 h-4 ${firestoreSynced ? 'text-[var(--dr-aqua)]' : 'text-zinc-500'}`}
          />
          <span>
            {firestoreSynced
              ? 'مزامنة سحابية لحظية مع الهاتف (تعمل على أي شبكة)'
              : 'سجّل الدخول بحساب Google لتفعيل المزامنة اللحظية'}
          </span>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <CapsuleSettingsCard
          isNativeWindowsExe={isNativeWindowsExe}
          webviewBridge={webviewBridge}
          capsulePrefs={capsulePrefs}
          updateCapsule={updateCapsule}
          capsuleHidden={capsuleHidden}
        />
        <div className="grid min-w-0 gap-4">
          <BatteryTelemetryCard
            phoneBattery={phoneBattery}
            phoneChargeLimitPct={phoneChargeLimitPct}
            batteryFresh={batteryFresh}
            batteryAtLimit={batteryAtLimit}
            batteryEtaLabel={batteryEtaLabel}
            onChangeChargeLimit={onChangeChargeLimit}
          />
          <AlertsSyncCard
            isNativeWindowsExe={isNativeWindowsExe}
            webviewBridge={webviewBridge}
            quietMode={quietMode}
            stealthAudioOnly={stealthAudioOnly}
            onToggleStealthAudioOnly={onToggleStealthAudioOnly}
            alarmRinging={alarmRinging}
            onTriggerRing={onTriggerRing}
            onDismissTwoWay={onDismissTwoWay}
          />
        </div>
      </div>
    </div>
  );
};

