import React from 'react';
import type { OnePlusDeviceSettings } from '../../firebase';
import { GlassSwitch } from '../ui/GlassSwitch';

export const PersistentCountdownToggleCard: React.FC<{
  persistentEnabled: boolean;
  onUpdateDeviceSettings: (patch: Partial<OnePlusDeviceSettings>) => void;
}> = ({ persistentEnabled, onUpdateDeviceSettings }) => (
  <div className="pt-4 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] flex items-start justify-between gap-4">
    <div className="space-y-1">
      <h3 id="persistent-countdown-label" className="text-sm font-bold text-[var(--text-primary)]">
        إشعار ثابت غني بالمعلومات في الستارة
      </h3>
      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
        يبقي الموعد القادم وتفاصيله والعدّاد التنازلي والترطيب والمهمة التالية ظاهرين في ستارة الإشعارات بصمت طوال اليوم.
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
