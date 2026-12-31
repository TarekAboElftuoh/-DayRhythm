import React from 'react';
import { Layers, Lock } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { GlassSwitch } from '../../ui/GlassSwitch';
import { taskSheetTokens } from './taskSheetTokens';

export interface OverlapChipProps {
  checked: boolean;
  onChange: (next: boolean) => void;
}

/** Pure-OLED "السماح بالتداخل" toggle modeled on Habits LockMergeToggle. */
export const OverlapChip: React.FC<OverlapChipProps> = ({ checked, onChange }) => {
  const Icon = checked ? Layers : Lock;
  return (
    <label className={checked ? taskSheetTokens.overlapOn : taskSheetTokens.overlapOff}>
      <Icon
        aria-hidden="true"
        strokeWidth={1.75}
        className="w-4 h-4 shrink-0"
      />
      <span className="min-w-0 flex-1 dr-phone-meta text-xs font-medium">السماح بالتداخل</span>
      <GlassSwitch
        checked={checked}
        size="sm"
        ariaLabel="السماح بالتداخل"
        onChange={(next) => {
          haptic('tick');
          onChange(next);
        }}
      />
    </label>
  );
};
