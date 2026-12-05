import React from 'react';
import { Lock } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';

/** "قفل الدمج": off = the habit may share its time with up to two others. */
export const LockMergeToggle: React.FC<{ locked: boolean; onChange: (next: boolean) => void; compact?: boolean }> = ({ locked, onChange, compact }) => (
  <button
    type="button"
    role="switch"
    aria-checked={locked}
    onClick={() => { haptic('tick'); onChange(!locked); }}
    className={`flex w-full items-center gap-2.5 rounded-xl border px-3 ${compact ? 'py-0.5 leading-tight' : 'min-h-[44px] py-2'} text-start cursor-pointer transition-colors ${
      locked ? 'border-[#7FFFD4]/50 bg-[#7FFFD4]/10' : 'border-white/[0.07] bg-[#000000] hover:bg-white/5'
    }`}
  >
    <Lock aria-hidden="true" strokeWidth={1.75} className={`h-4 w-4 shrink-0 ${locked ? 'text-[#7FFFD4]' : 'text-zinc-500'}`} />
    <span className="min-w-0 flex-1">
      <span className="block text-xs font-bold text-zinc-100">قفل الدمج (عادة حصرية)</span>
      <span className="block text-[11px] text-zinc-500">تمنع دمج أو تداخل أي عادة أخرى معها</span>
    </span>
    <span aria-hidden="true" className={`flex h-5 w-9 shrink-0 rounded-full border p-0.5 ${locked ? 'justify-end border-[#7FFFD4] bg-[#7FFFD4]/25' : 'justify-start border-white/10 bg-[#18181B]'}`}>
      <span className={`h-full aspect-square rounded-full ${locked ? 'bg-[#7FFFD4]' : 'bg-zinc-500'}`} />
    </span>
  </button>
);
