import React from 'react';
import { haptic } from '../../services/hapticBridge';
import { GlassSwitch } from '../ui/GlassSwitch';

/** "السماح بالتداخل": may share time with tasks and habits; hard locks still apply. */
export const AllowOverlapRow: React.FC<{ checked: boolean; onChange: (next: boolean) => void; label?: string }> = ({
  checked,
  onChange,
  label = 'السماح بالتداخل',
}) => (
  <label className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#18181B] [.aqua-sheet_&]:border-[var(--border-subtle)] [.aqua-sheet_&]:bg-[var(--bg-card-elevated)] px-3">
    <span className="text-xs font-semibold text-zinc-100 [.aqua-sheet_&]:text-[var(--text-primary)]">{label}</span>
    <GlassSwitch checked={checked} size="sm" ariaLabel={label} onChange={(next) => { haptic('tick'); onChange(next); }} />
  </label>
);
