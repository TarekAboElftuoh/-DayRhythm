import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { sheetChip, taskSheetTokens } from './taskSheetTokens';

const PRESETS = [15, 30, 45, 60, 90] as const;
const STEP = 5;
const MAX_MIN = 720;

export interface DurationTrayProps {
  value: number | undefined;
  onChange: (min: number | undefined) => void;
}

/** Pure-OLED duration tray: بدون · 15 · 30 · 45 · 60 · 90 + -/+5m stepper. */
export const DurationTray: React.FC<DurationTrayProps> = ({ value, onChange }) => {
  const set = (next: number | undefined) => {
    haptic('tick');
    onChange(next);
  };

  return (
    <div role="group" aria-label="المدة" className={taskSheetTokens.tray}>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={!value}
          onClick={() => set(undefined)}
          className={sheetChip(!value)}
        >
          بدون
        </button>
        {PRESETS.map((min) => (
          <button
            key={min}
            type="button"
            aria-pressed={value === min}
            onClick={() => set(min)}
            className={sheetChip(value === min)}
          >
            <bdi dir="ltr" className="font-mono-tabular">{min}</bdi>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)]">
        <button
          type="button"
          aria-label="إنقاص 5 دقائق"
          disabled={!value}
          onClick={() => set(value && value > STEP ? value - STEP : undefined)}
          className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)] disabled:cursor-default disabled:opacity-35"
        >
          <Minus strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="text-xs font-medium text-[var(--text-primary)]">
          <bdi dir="ltr" className="font-mono-tabular">{value ?? 0}</bdi> د
        </span>
        <button
          type="button"
          aria-label="زيادة 5 دقائق"
          disabled={(value ?? 0) >= MAX_MIN}
          onClick={() => set(Math.min(MAX_MIN, (value ?? 0) + STEP))}
          className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)] disabled:cursor-default disabled:opacity-35"
        >
          <Plus strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
