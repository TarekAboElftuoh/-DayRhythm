import React from 'react';
import { haptic } from '../../services/hapticBridge';
import { GlassSwitch } from '../ui/GlassSwitch';

/** "يسمح بالتداخل": the task may share its time with tasks and habits; hard locks still apply. */
export const AllowOverlapRow: React.FC<{ checked: boolean; onChange: (next: boolean) => void }> = ({ checked, onChange }) => (
  <label className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/15 px-3">
    <span className="text-xs font-semibold text-zinc-100">يسمح بالتداخل</span>
    <GlassSwitch checked={checked} size="sm" ariaLabel="يسمح بالتداخل" onChange={(next) => { haptic('tick'); onChange(next); }} />
  </label>
);
