import React from 'react';
import {
  CASCADE_SHIFT_MAX, CASCADE_SHIFT_MIN, CASCADE_SHIFT_STEP, QUICK_DEFER_PRESETS,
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
      <div className="text-center text-2xl font-bold text-[var(--dr-aqua)]">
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
        className="sun:[&>div>div:first-child]:bg-[var(--dr-aqua)]/70 sun:[&>div>div:last-child]:bg-[var(--dr-aqua)]"
      />
      <div className="flex justify-between px-2.5 dr-phone-meta text-xs text-[var(--text-muted)]" aria-hidden="true">
        <span><bdi dir="ltr">{CASCADE_SHIFT_MIN}</bdi> د</span>
        <span><bdi dir="ltr">{CASCADE_SHIFT_MAX}</bdi> د</span>
      </div>
      <div className="mt-1 flex justify-center gap-2">
        {QUICK_DEFER_PRESETS.map((min) => (
          <button
            key={min}
            type="button"
            aria-pressed={shiftMin === min}
            disabled={disabled}
            onClick={() => change(min)}
            className="dr-press dr-press--chip glass-pill h-11 min-w-11 cursor-pointer px-3 dr-phone-meta text-xs font-semibold aria-pressed:text-[var(--dr-aqua)] sun:aria-pressed:text-[#0A7A61]"
          >
            <bdi dir="ltr">{min}</bdi> د
          </button>
        ))}
      </div>
    </div>
  );
};
