import React from 'react';
import { RefreshCw } from 'lucide-react';
import { APP_VERSION } from '../../types/dayrhythm';
import { recordVersionTap } from '../../utils/developerMode';
import type { UpdateCheckResult } from '../../services/updateCheckService';
import { GlassButton } from '../ui/GlassButton';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsGroup, SettingsRow } from '../ui/SettingsGroup';

interface PcSystemGroupProps {
  isNativeWindowsExe: boolean;
  autoLaunch: boolean;
  onToggleAutoLaunch: (enabled: boolean) => void;
  onCheckAppUpdates?: () => void;
  isCheckingUpdates?: boolean;
  availableUpdate?: UpdateCheckResult | null;
}

/** Windows system settings: auto-launch with Windows + EXE update check and version. */
export const PcSystemGroup: React.FC<PcSystemGroupProps> = ({
  isNativeWindowsExe,
  autoLaunch,
  onToggleAutoLaunch,
  onCheckAppUpdates,
  isCheckingUpdates = false,
  availableUpdate = null,
}) => (
  <SettingsGroup title="النظام" topic="system">
    {isNativeWindowsExe && (
      <SettingsRow
        id="win-autolaunch-label"
        label="التشغيل مع ويندوز"
        hint="يبدأ مصغّراً في شريط النظام لتبقى الكبسولة والتنبيهات 24/7"
      >
        <GlassSwitch
          checked={autoLaunch}
          ariaLabelledBy="win-autolaunch-label"
          onChange={onToggleAutoLaunch}
        />
      </SettingsRow>
    )}

    <SettingsRow
      label="التحديثات"
      hint={
        <span className="inline-flex items-center gap-1.5">
          <span>الإصدار الحالي</span>
          <bdi dir="ltr" className="font-mono-tabular text-ink" onClick={recordVersionTap}>
            {APP_VERSION}
          </bdi>
        </span>
      }
    >
      {onCheckAppUpdates && (
        <GlassButton
          size="md"
          onClick={onCheckAppUpdates}
          disabled={isCheckingUpdates}
          className="shrink-0 text-xs font-bold"
        >
          <RefreshCw
            strokeWidth={1.75}
            className={`h-4 w-4 ${isCheckingUpdates ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {availableUpdate?.hasUpdate
              ? `يتوفر إصدار ${availableUpdate.latestVersion}`
              : 'فحص الآن'}
          </span>
        </GlassButton>
      )}
    </SettingsRow>
  </SettingsGroup>
);
