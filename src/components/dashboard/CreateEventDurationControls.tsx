import React, { useRef } from 'react';
import { canStartHorizontalGesture } from '../../utils/edgeGuard';
import { haptic } from '../../services/hapticBridge';
import { eventSheetBorder, eventSheetSurface } from '../eventSheet/eventSheetTokens';

const STEP = 5; // minutes per snapped step
const DURATION_MAX = 480; // matches the create-event clamp
const DURATION_PX_PER_STEP = 14; // drag distance per 5-minute step in the stepper

const clampDuration = (min: number, lo = 0) => Math.max(lo, Math.min(DURATION_MAX, Math.round(min / STEP) * STEP));
const formatDuration = (min: number) => {
  if (min <= 0) return 'بدون';
  if (min < 60) return `${min}د`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}س ${m}د` : `${h}س`;
};

/** Light haptic per snapped step, routed through the unified haptic bridge. */
export function scrubTick() {
  haptic('tick');
}

/** `− [ بدون ] +` pill: tap steps by 5 min, horizontal drag scrubs by 5 min. */
export const DurationStepper: React.FC<{ value: number; onChange: (v: number) => void; min?: number }> = ({ value, onChange, min = 0 }) => {
  const dragRef = useRef<{ startX: number; startVal: number } | null>(null);

  const setDuration = (next: number) => {
    if (next === value) return;
    onChange(next);
    scrubTick();
  };

  const sideBtn =
    'dr-press dr-press--chip flex min-h-[44px] w-11 pointer-fine:sm:min-h-[34px] sm:w-9 shrink-0 items-center justify-center text-base font-bold text-[var(--text-muted)] hover:text-ink cursor-pointer disabled:opacity-30 disabled:cursor-default';

  return (
    <div
      dir="ltr"
      className={`flex min-h-[44px] pointer-fine:sm:min-h-[34px] flex-[1.6] items-stretch overflow-hidden rounded-xl border select-none ${eventSheetBorder} ${eventSheetSurface}`}
    >
      <button
        type="button"
        aria-label="تقليل المدة"
        disabled={value <= min}
        onClick={() => setDuration(clampDuration(value - STEP, min))}
        className={sideBtn}
      >
        −
      </button>
      <div
        role="slider"
        tabIndex={0}
        aria-label="المدة"
        aria-valuemin={min}
        aria-valuemax={DURATION_MAX}
        aria-valuenow={value}
        aria-valuetext={formatDuration(value)}
        onPointerDown={(e) => {
          if (!canStartHorizontalGesture(e)) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { startX: e.clientX, startVal: value };
        }}
        onPointerMove={(e) => {
          const s = dragRef.current;
          if (!s) return;
          const steps = Math.round((e.clientX - s.startX) / DURATION_PX_PER_STEP);
          setDuration(clampDuration(s.startVal + steps * STEP, min));
        }}
        onPointerUp={(e) => {
          dragRef.current = null;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          setDuration(clampDuration(value + (e.key === 'ArrowRight' ? STEP : -STEP), min));
        }}
        className="flex flex-1 touch-none cursor-ew-resize items-center justify-center font-mono-tabular text-xs font-bold text-[var(--text-muted)] hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--text-muted)]"
      >
        {formatDuration(value)}
      </div>
      <button
        type="button"
        aria-label="زيادة المدة"
        disabled={value >= DURATION_MAX}
        onClick={() => setDuration(clampDuration(value + STEP))}
        className={sideBtn}
      >
        +
      </button>
    </div>
  );
};
