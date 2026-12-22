import React from 'react';
import { haptic } from '../../services/hapticBridge';
import { GlassSwitch } from '../ui/GlassSwitch';

/** "السماح بالتداخل": may share time with tasks and habits; hard locks still apply. */
export const AllowOverlapRow: React.FC<{ checked: boolean; onChange: (next: boolean) => void; label?: string }> = ({
  checked,
  onChange,
  label = 'السماح بالتداخل',
}) => (
  <label className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-hairline bg-well px-3">
    <span className="dr-phone-meta text-xs font-semibold text-ink">{label}</span>
    <GlassSwitch checked={checked} size="sm" ariaLabel={label} onChange={(next) => { haptic('tick'); onChange(next); }} />
  </label>
);
