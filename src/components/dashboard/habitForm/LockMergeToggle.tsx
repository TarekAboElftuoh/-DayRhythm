import React from 'react';
import { Layers, Lock } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { GlassSwitch } from '../../ui/GlassSwitch';

/**
 * "يسمح بالتداخل": on = the habit may share its time with up to two others.
 * The stored flag stays `lockMerge`, so the switch shows and writes its inverse.
 */
export const LockMergeToggle: React.FC<{ locked: boolean; onChange: (next: boolean) => void; compact?: boolean; disabled?: boolean }> = ({ locked, onChange, compact, disabled }) => {
  const Icon = locked ? Lock : Layers;
  return (
    <label
      className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border px-3 ${compact ? 'py-1.5' : 'py-2'} text-start cursor-pointer transition-colors ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${
        locked ? 'border-white/[0.15] bg-[#000000] hover:bg-white/5' : 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/10'
      }`}
    >
      <Icon aria-hidden="true" strokeWidth={1.75} className={`h-4 w-4 shrink-0 ${locked ? 'text-zinc-500' : 'text-[var(--dr-aqua)]'}`} />
      <span className="min-w-0 flex-1 text-xs font-bold text-zinc-100">يسمح بالتداخل</span>
      <GlassSwitch
        checked={!locked}
        disabled={disabled}
        size="sm"
        ariaLabel="يسمح بالتداخل"
        onChange={(next) => { haptic('tick'); onChange(!next); }}
      />
    </label>
  );
};
