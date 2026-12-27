import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { OnePlusDeviceSettings } from '../../firebase';
import type { AlarmFamily } from '../../services/nativeBridgeTypes';
import { haptic } from '../../services/hapticBridge';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsGroup, SettingsRow } from '../ui/SettingsGroup';
import { VibrateSoundChips } from './VibrateSoundChips';

interface PhoneAlertSliderCardProps {
  deviceSettings: OnePlusDeviceSettings;
  onUpdateDeviceSettings: (patch: Partial<OnePlusDeviceSettings>) => void;
  vibrateSoundFamilies?: readonly AlarmFamily[];
  onChangeVibrateFamilies?: (next: AlarmFamily[]) => void;
}

/** Android-only Alert Slider toggle + full per-family Vibrate sound customization when linked. */
export const PhoneAlertSliderCard: React.FC<PhoneAlertSliderCardProps> = ({
  deviceSettings,
  onUpdateDeviceSettings,
  vibrateSoundFamilies,
  onChangeVibrateFamilies,
}) => {
  const enabled = deviceSettings.alertSliderEnabled !== false;

  return (
    <SettingsGroup title="زر التنبيه (Alert Slider)" Icon={SlidersHorizontal}>
      <SettingsRow
        id="alert-slider-link-label"
        label={
          <>
            ربط زر التنبيه (<bdi dir="ltr">Alert Slider</bdi>)
          </>
        }
        hint={
          enabled
            ? 'اهتزاز: التنبيهات تهتز فقط. صامت: إشعار صامت حتى للدواء، ما عدا الصلاة والاستيقاظ.'
            : 'التطبيق يتجاهل الزر تماماً: كل تنبيه يرن بإعداداته.'
        }
      >
        <GlassSwitch
          checked={enabled}
          ariaLabelledBy="alert-slider-link-label"
          onChange={(checked) => {
            haptic('tick');
            onUpdateDeviceSettings({ alertSliderEnabled: checked });
          }}
        />
      </SettingsRow>

      {enabled && onChangeVibrateFamilies && (
        <VibrateSoundChips value={vibrateSoundFamilies} onChange={onChangeVibrateFamilies} />
      )}
    </SettingsGroup>
  );
};
