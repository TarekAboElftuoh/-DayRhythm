import React from 'react';
import { Lock } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { GlassSwitch } from '../../ui/GlassSwitch';

/** "قفل الدمج": off = the habit may share its time with up to two others. */
export const LockMergeToggle: React.FC<{ locked: boolean; onChange: (next: boolean) => void; compact?: boolean; disabled?: boolean }> = ({ locked, onChange, compact, disabled }) => (
  <label
    className={`flex w-full items-center gap-2.5 rounded-xl border px-3 ${compact ? 'min-h-[40px] py-1.5' : 'min-h-[44px] py-2'} text-start cursor-pointer transition-colors ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${
      locked ? 'border-[#7FFFD4]/50 bg-[#7FFFD4]/10' : 'border-white/[0.15] bg-[#000000] hover:bg-white/5'
    }`}
  >
    <Lock aria-hidden="true" strokeWidth={1.75} className={`h-4 w-4 shrink-0 ${locked ? 'text-[#7FFFD4]' : 'text-zinc-500'}`} />
    <span className="min-w-0 flex-1 text-xs font-bold text-zinc-100">قفل الدمج</span>
    <GlassSwitch
      checked={locked}
      disabled={disabled}
      size="sm"
      ariaLabel="قفل الدمج"
      onChange={(next) => { haptic('tick'); onChange(next); }}
    />
  </label>
);
