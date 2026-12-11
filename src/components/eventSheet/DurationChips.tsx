import React from 'react';
import { DurationStepper, scrubTick } from '../dashboard/CreateEventDurationControls';
import { eventSheetTokens } from './eventSheetTokens';

export type DurationMinFloor = 0 | 5;

export const DURATION_STEP_MIN = 5;
export const DURATION_MAX_MIN = 480;

export const DURATION_CHIP_PRESETS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 30, label: '30د' },
  { value: 60, label: '1س' },
  { value: 90, label: '1.5س' },
  { value: 120, label: '2س' },
];

/** Clamps and snaps duration in 5-min increments respecting the 0 or 5 floor. */
export function clampDurationWithFloor(minutes: number, min: DurationMinFloor = 0): number {
  const snapped = Math.round(minutes / DURATION_STEP_MIN) * DURATION_STEP_MIN;
  return Math.max(min, Math.min(DURATION_MAX_MIN, snapped));
}

/** Steps duration by `deltaSteps * 5` minutes respecting the configured floor. */
export function stepDuration(current: number, deltaSteps: number, min: DurationMinFloor = 0): number {
  return clampDurationWithFloor(current + deltaSteps * DURATION_STEP_MIN, min);
}

export interface DurationChipsProps {
  value: number;
  onChange: (minutes: number) => void;
  min?: DurationMinFloor;
}

/** Four 44px duration presets paired with the existing 5-min DurationStepper. */
export const DurationChips: React.FC<DurationChipsProps> = ({ value, onChange, min = 0 }) => {
  const selectPreset = (presetMin: number) => {
    const next = clampDurationWithFloor(presetMin, min);
    if (next === value) return;
    onChange(next);
    scrubTick();
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-2">
        {DURATION_CHIP_PRESETS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            aria-pressed={value === opt.value}
            onClick={() => selectPreset(opt.value)}
            className={`${value === opt.value ? eventSheetTokens.chipOn : eventSheetTokens.chip} font-mono-tabular`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <div className="flex items-stretch">
        <DurationStepper value={value} onChange={onChange} min={min} />
      </div>
    </div>
  );
};
