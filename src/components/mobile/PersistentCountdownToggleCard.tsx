import React from 'react';
import type { OnePlusDeviceSettings } from '../../firebase';
import { GlassSwitch } from '../ui/GlassSwitch';

export const PersistentCountdownToggleCard: React.FC<{
  persistentEnabled: boolean;
  onUpdateDeviceSettings: (patch: Partial<OnePlusDeviceSettings>) => void;
}> = ({ persistentEnabled, onUpdateDeviceSettings }) => (
  <div className="pt-4 border-t border-hairline flex items-center justify-between gap-4">
    <div className="space-y-1">
      <h3 id="persistent-countdown-label" className="dr-phone-body text-sm font-semibold text-ink">
        إشعار ثابت
      </h3>
      <p className="dr-phone-meta text-xs text-[var(--text-muted)]">
        الموعد القادم والعدّاد في الإشعارات
      </p>
    </div>
    <GlassSwitch
      ariaLabelledBy="persistent-countdown-label"
      checked={persistentEnabled}
      onChange={(checked) => onUpdateDeviceSettings({ persistentCountdownNotif: checked })}
      className="shrink-0"
    />
  </div>
);
