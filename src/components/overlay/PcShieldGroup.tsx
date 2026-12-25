import React from 'react';
import { useCurrentMinuteTick } from '../../app/stores/clockStore';
import { useScreenShield } from '../../hooks/useScreenShield';
import { haptic } from '../../services/hapticBridge';
import { ShieldCapabilityStatus } from '../lifeProfile/ShieldCapabilityStatus';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsGroup, SettingsRow } from '../ui/SettingsGroup';

interface PcShieldGroupProps {
  bedtimeMin: number;
  wakeMin: number;
  timeZone: string;
  isNativeWindowsExe: boolean;
}

/** Windows-only Screen Shield controls: PC grayscale + live native capability status. */
export const PcShieldGroup: React.FC<PcShieldGroupProps> = ({
  bedtimeMin,
  wakeMin,
  timeZone,
  isNativeWindowsExe,
}) => {
  const nowTickMin = useCurrentMinuteTick();
  const { prefs, payload, updatePrefs } = useScreenShield({
    bedtimeMin,
    wakeMin,
    timeZone,
    nowTickMin,
  });

  return (
    <SettingsGroup title="درع الشاشة على ويندوز" topic="shield">
      <SettingsRow
        id="pc-shield-grayscale-label"
        label="تدرّج رمادي (المرحلتان 2 و3)"
        hint="يُطبَّق تلقائياً قبل النوم على شاشة ويندوز عند تفعيل الدرع"
      >
        <GlassSwitch
          checked={prefs.pcGrayscale}
          ariaLabelledBy="pc-shield-grayscale-label"
          onChange={(checked) => {
            haptic('tick');
            updatePrefs({ pcGrayscale: checked });
          }}
        />
      </SettingsRow>

      {isNativeWindowsExe && (
        <div className="py-3 text-xs">
          <ShieldCapabilityStatus payload={payload} canRequest />
        </div>
      )}
    </SettingsGroup>
  );
};
