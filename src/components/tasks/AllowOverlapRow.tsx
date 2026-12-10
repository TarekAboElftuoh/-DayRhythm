import React from 'react';
import { haptic } from '../../services/hapticBridge';
import { GlassSwitch } from '../ui/GlassSwitch';

/** "يسمح بالتداخل" / "السماح بالتداخل": may share time with tasks and habits; hard locks still apply. */
export const AllowOverlapRow: React.FC<{ checked: boolean; onChange: (next: boolean) => void; label?: string }> = ({
  checked,
  onChange,
  label = 'يسمح بالتداخل',
}) => (
  <label className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#18181B] px-3 [html.theme-sun_&]:border-black/15 [html.theme-sun_&]:bg-white">
    <span className="text-xs font-semibold text-zinc-100 [html.theme-sun_&]:text-zinc-900">{label}</span>
    <GlassSwitch checked={checked} size="sm" ariaLabel={label} onChange={(next) => { haptic('tick'); onChange(next); }} />
  </label>
);
