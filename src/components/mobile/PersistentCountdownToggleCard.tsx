import React from 'react';
import { Bell } from 'lucide-react';
import type { OnePlusDeviceSettings } from '../../firebase';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsRow } from '../ui/SettingsGroup';

export const PersistentCountdownToggleCard: React.FC<{
  persistentEnabled: boolean;
  onUpdateDeviceSettings: (patch: Partial<OnePlusDeviceSettings>) => void;
}> = ({ persistentEnabled, onUpdateDeviceSettings }) => (
  <div className="border-t border-hairline">
    <SettingsRow
      id="persistent-countdown-label"
      icon={<Bell strokeWidth={1.75} />}
      label="إشعار ثابت"
      hint="الموعد القادم والعدّاد في الإشعارات"
    >
      <GlassSwitch
        ariaLabelledBy="persistent-countdown-label"
        checked={persistentEnabled}
        onChange={(checked) => onUpdateDeviceSettings({ persistentCountdownNotif: checked })}
        className="shrink-0"
      />
    </SettingsRow>
  </div>
);
