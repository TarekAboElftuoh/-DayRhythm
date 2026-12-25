import React from 'react';
import { RefreshCw } from 'lucide-react';
import { APP_VERSION } from '../../types/dayrhythm';
import { recordVersionTap } from '../../utils/developerMode';
import type { UpdateCheckResult } from '../../services/updateCheckService';
import { GlassButton } from '../ui/GlassButton';
import { SettingsGroup, SettingsRow } from '../ui/SettingsGroup';

interface PhoneSystemCardProps {
  onCheckAppUpdates?: () => void;
  isCheckingUpdates?: boolean;
  availableUpdate?: UpdateCheckResult | null;
}

/** Phone system section: APK update check + current app version. */
export const PhoneSystemCard: React.FC<PhoneSystemCardProps> = ({
  onCheckAppUpdates,
  isCheckingUpdates = false,
  availableUpdate = null,
}) => (
  <SettingsGroup title="النظام" topic="system">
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
              : 'فحص التحديثات'}
          </span>
        </GlassButton>
      )}
    </SettingsRow>
  </SettingsGroup>
);
