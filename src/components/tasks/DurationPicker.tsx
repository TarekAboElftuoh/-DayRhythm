import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';

const PRESETS = [15, 30, 45, 60];
const STEP = 5;

export const chipClass = (on: boolean): string =>
  `flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border px-3 text-xs cursor-pointer transition-colors ${
    on ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/12 text-[var(--dr-aqua)]' : 'border-white/15 text-zinc-400'
  }`;

/** `undefined` = a point task (no length). */
export const DurationPicker: React.FC<{ value: number | undefined; onChange: (min: number | undefined) => void }> = ({ value, onChange }) => {
  const set = (next: number | undefined) => { haptic('tick'); onChange(next); };
  return (
    <div role="group" aria-label="المدة" className="flex flex-wrap items-center gap-1">
      {PRESETS.map((min) => (
        <button key={min} type="button" aria-pressed={value === min} onClick={() => set(min)} className={`${chipClass(value === min)} font-mono-tabular`}>
          {min}
        </button>
      ))}
      <div className="flex items-center rounded-xl border border-white/15">
        <button type="button" aria-label="أقل ٥ دقائق" disabled={!value} onClick={() => set(value && value > STEP ? value - STEP : undefined)} className="flex min-h-[44px] min-w-[44px] items-center justify-center text-zinc-400 cursor-pointer disabled:opacity-40">
          <Minus strokeWidth={1.75} className="h-4 w-4" />
        </button>
        <span className="min-w-[48px] text-center text-xs text-zinc-200"><bdi dir="ltr" className="font-mono-tabular">{value ?? 0}</bdi> د</span>
        <button type="button" aria-label="زيادة ٥ دقائق" onClick={() => set(Math.min(720, (value ?? 0) + STEP))} className="flex min-h-[44px] min-w-[44px] items-center justify-center text-zinc-400 cursor-pointer">
          <Plus strokeWidth={1.75} className="h-4 w-4" />
        </button>
      </div>
      <button type="button" aria-pressed={!value} onClick={() => set(undefined)} className={chipClass(!value)}>بدون مدة</button>
    </div>
  );
};
