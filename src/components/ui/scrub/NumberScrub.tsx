import React from 'react';
import { ScrubTrack } from './ScrubTrack';

/** Fluid numeric scrub (replaces number input + ± buttons): drag/tap/arrows. */
export const NumberScrub: React.FC<{
  value: number; min: number; max: number; step?: number; pxPerStep?: number;
  unit?: string; label?: string; onChange: (n: number) => void;
}> = ({ value, min, max, step = 1, pxPerStep = 10, unit = '', label, onChange }) => (
  <ScrubTrack
    value={value} min={min} max={max} step={step} pxPerStep={pxPerStep} onChange={onChange} relative
    aria-label={label} aria-valuetext={`${value}${unit ? ` ${unit}` : ''}`}
    className="flex h-11 items-center justify-center rounded-full font-mono-tabular text-sm font-bold text-[var(--dr-aqua)]"
  >
    <span dir="rtl">{value}{unit && <span className="ms-1 text-[10px] font-medium text-zinc-500">{unit}</span>}</span>
  </ScrubTrack>
);
