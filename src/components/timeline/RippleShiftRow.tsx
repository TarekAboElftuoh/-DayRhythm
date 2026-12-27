import React from 'react';
import { FastForward } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import type { RippleShiftPreset } from './timelineRipple';

/** "Defer everything after this": one tap on 5, 10 or 15 minutes, the same choices as an alert snooze. */
export const RippleShiftRow: React.FC<{
  presets: RippleShiftPreset[];
  disabled: boolean;
  onShift: (preset: RippleShiftPreset) => void;
}> = ({ presets, disabled, onShift }) => {
  const count = Math.max(0, ...presets.map((p) => p.changes.length));
  return (
    <div role="group" aria-label="تأجيل المواعيد التالية اليوم" className="flex min-h-11 items-center gap-2 dr-phone-meta text-xs">
      <FastForward strokeWidth={1.75} className="h-4 w-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-start font-semibold text-ink">
        تأجيل التالي{count > 0 && <span className="font-medium text-[var(--text-muted)]"> (<bdi dir="ltr">{count}</bdi>)</span>}
      </span>
      {presets.map((preset) => (
        <button
          key={preset.shiftMin}
          type="button"
          disabled={disabled || preset.changes.length === 0}
          aria-label={`تأجيل المواعيد التالية ${preset.shiftMin} دقيقة`}
          onClick={() => { haptic('click'); onShift(preset); }}
          className="dr-press dr-press--chip glass-pill h-11 min-w-11 shrink-0 cursor-pointer px-3 font-semibold text-ink transition-opacity duration-200 disabled:cursor-default disabled:opacity-40"
        >
          <bdi dir="ltr">+{preset.shiftMin}</bdi> د
        </button>
      ))}
    </div>
  );
};
