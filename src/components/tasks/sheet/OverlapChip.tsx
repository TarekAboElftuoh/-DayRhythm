import React from 'react';
import { Layers, Lock } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { GlassSwitch } from '../../ui/GlassSwitch';
import { taskSheetTokens } from './taskSheetTokens';

export interface OverlapChipProps {
  checked: boolean;
  onChange: (next: boolean) => void;
}

/** Pure-OLED "يسمح بالتداخل" toggle modeled on Habits LockMergeToggle. */
export const OverlapChip: React.FC<OverlapChipProps> = ({ checked, onChange }) => {
  const Icon = checked ? Layers : Lock;
  return (
    <label className={checked ? taskSheetTokens.overlapOn : taskSheetTokens.overlapOff}>
      <Icon
        aria-hidden="true"
        strokeWidth={1.75}
        className={`h-4 w-4 shrink-0 ${checked ? 'text-[var(--dr-aqua)]' : 'text-zinc-500'}`}
      />
      <span className="min-w-0 flex-1 text-xs font-bold text-zinc-100">يسمح بالتداخل</span>
      <GlassSwitch
        checked={checked}
        size="sm"
        ariaLabel="يسمح بالتداخل"
        onChange={(next) => {
          haptic('tick');
          onChange(next);
        }}
      />
    </label>
  );
};
