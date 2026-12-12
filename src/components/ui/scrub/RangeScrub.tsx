import React from 'react';
import { clamp01 } from './scrubMath';
import { ScrubTrack } from './ScrubTrack';

export interface RangeScrubProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  onRelease?: (v: number) => void;
  label?: string;
  valueText?: string;
  rtl?: boolean;
  className?: string;
}

/** RTL-capable 44px range scrub slider with 20px thumb, shared by volume and shift controls. */
export const RangeScrub: React.FC<RangeScrubProps> = ({
  value,
  min,
  max,
  step = 1,
  onChange,
  onRelease,
  label,
  valueText,
  rtl = true,
  className = '',
}) => {
  const span = Math.max(1e-9, max - min);
  const pct = clamp01((value - min) / span) * 100;

  return (
    <ScrubTrack
      value={value}
      min={min}
      max={max}
      step={step}
      rtl={rtl}
      onChange={onChange}
      onRelease={onRelease}
      aria-label={label}
      aria-valuetext={valueText}
      className={`relative flex h-11 w-full cursor-pointer items-center rounded-full px-2.5 [html.theme-sun_&]:border-black/15 [html.theme-sun_&]:bg-white ${className}`}
    >
      <div className="relative h-1.5 w-full rounded-full bg-white/[0.08] [html.theme-sun_&]:bg-black/10">
        <div
          className="absolute inset-y-0 start-0 rounded-full bg-[#7FFFD4]/70 [html.theme-sun_&]:bg-[#0a6650]/70"
          style={{ width: `${pct}%` }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-5 w-5 rounded-full border border-black/25 bg-[#7FFFD4] [html.theme-sun_&]:bg-[#0a6650]"
          style={{
            insetInlineStart: `${pct}%`,
            transform: `translate(${rtl ? '50%' : '-50%'}, -50%)`,
          }}
        />
      </div>
    </ScrubTrack>
  );
};
