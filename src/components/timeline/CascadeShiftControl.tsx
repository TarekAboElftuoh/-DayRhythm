import React from 'react';
import {
  CASCADE_SHIFT_MAX, CASCADE_SHIFT_MIN, CASCADE_SHIFT_PRESETS, CASCADE_SHIFT_STEP,
} from '../../engines/rhythm/cascadeShift';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { haptic } from '../../services/hapticBridge';
import { RangeScrub } from '../ui/scrub/RangeScrub';
import { sheetRail } from '../ui/sheetTokens';
import { ShiftAmount } from './ShiftAmount';

interface CascadeShiftControlProps {
  shiftMin: number;
  disabled: boolean;
  onChange: (min: number) => void;
}

export const CascadeShiftControl: React.FC<CascadeShiftControlProps> = ({ shiftMin, disabled, onChange }) => {
  const change = (min: number) => {
    if (disabled || shiftMin === min) return;
    haptic('tick');
    onChange(min);
  };

  return (
    <div className={`${sheetRail} shrink-0`}>
      <div className="text-center text-2xl font-bold text-[#7FFFD4] [html.theme-sun_&]:text-[#0A7A61]">
        <ShiftAmount min={shiftMin} />
      </div>
      <RangeScrub
        value={shiftMin}
        min={CASCADE_SHIFT_MIN}
        max={CASCADE_SHIFT_MAX}
        step={CASCADE_SHIFT_STEP}
        onChange={change}
        label="مدة الإزاحة"
        valueText={formatDurationAr(shiftMin)}
        rtl
        className="[html.theme-sun_&>div>div:first-child]:bg-[#0A7A61]/70 [html.theme-sun_&>div>div:last-child]:bg-[#0A7A61]"
      />
      <div className="flex justify-between px-2.5 text-xs text-zinc-400 [html.theme-sun_&]:text-zinc-600" aria-hidden="true">
        <span><bdi dir="ltr">{CASCADE_SHIFT_MIN}</bdi> د</span>
        <span><bdi dir="ltr">{CASCADE_SHIFT_MAX}</bdi> د</span>
      </div>
      <div className="mt-1 flex justify-center gap-2">
        {CASCADE_SHIFT_PRESETS.map((min) => (
          <button
            key={min}
            type="button"
            aria-pressed={shiftMin === min}
            disabled={disabled}
            onClick={() => change(min)}
            className="glass-pill h-11 min-w-11 cursor-pointer px-3 text-xs font-semibold aria-pressed:text-[#7FFFD4] [html.theme-sun_&[aria-pressed=true]]:text-[#0A7A61]"
          >
            <bdi dir="ltr">{min}</bdi> د
          </button>
        ))}
      </div>
    </div>
  );
};
