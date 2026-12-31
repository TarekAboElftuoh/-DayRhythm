import React, { useRef } from 'react';
import { m } from 'framer-motion';
import type { AppLanguage } from '../../types/dayrhythm';
import { canStartHorizontalGesture } from '../../utils/edgeGuard';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { SPRING_SNAPPY } from './types';
import { DAY_MIN, DUR_MAX, DUR_MIN, STEP } from './TimeScrubber';
import { TimeText } from '../ui/TimeText';

const DUR_PX_PER_STEP = 14; // drag distance per 5-minute step in the duration bar
const snapDur = (m: number) => Math.max(DUR_MIN, Math.min(DUR_MAX, Math.round(m / STEP) * STEP));

/**
 * Elastic duration pill: drag horizontally to stretch or shrink in 5-minute steps (min 5).
 * The fill grows with a spring; the live end time sits on the right.
 */
export const DurationBar = React.memo(function DurationBar({
  value,
  startMin,
  language,
  onChange,
}: {
  value: number;
  startMin: number;
  language: AppLanguage;
  onChange: (min: number) => void;
}) {
  const dragRef = useRef<{ x0: number; v0: number } | null>(null);

  const setDuration = (next: number) => {
    if (next === value) return;
    onChange(next);
    haptic('tick');
  };

  // sqrt keeps short durations visibly filled while the full 8h still reaches the end.
  const fillRatio = Math.min(1, Math.sqrt(value / DUR_MAX));

  return (
    <div
      dir="ltr"
      role="slider"
      tabIndex={0}
      aria-label="المدة"
      aria-valuemin={DUR_MIN}
      aria-valuemax={Math.max(DUR_MAX, value)}
      aria-valuenow={value}
      aria-valuetext={formatDurationAr(value)}
      onPointerDown={(e) => {
        if (!canStartHorizontalGesture(e)) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { x0: e.clientX, v0: value };
      }}
      onPointerMove={(e) => {
        const s = dragRef.current;
        if (!s) return;
        const steps = Math.round((e.clientX - s.x0) / DUR_PX_PER_STEP);
        setDuration(snapDur(s.v0 + steps * STEP));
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
        setDuration(snapDur(value + (e.key === 'ArrowRight' ? STEP : -STEP)));
      }}
      className="relative flex h-12 touch-none select-none cursor-ew-resize items-center overflow-hidden rounded-xl border border-hairline bg-well focus:outline-none focus-visible:border-[var(--dr-aqua)]"
    >
      <m.div
        className="absolute inset-0 bg-[var(--dr-aqua)]/20"
        initial={false}
        animate={{ x: `${(fillRatio - 1) * 100}%` }}
        transition={SPRING_SNAPPY}
      >
        {/* The edge is open in the middle, so it never cuts through the label. */}
        <span className="absolute right-0 top-0 h-2 w-0.5 bg-[var(--dr-aqua)]" />
        <span className="absolute bottom-0 right-0 h-2 w-0.5 bg-[var(--dr-aqua)]" />
      </m.div>
      <span dir="rtl" className="relative z-10 flex-1 text-center font-mono-tabular text-[17px] font-bold text-[var(--dr-ink-on-wash)]">
        {formatDurationAr(value)}
      </span>
      <span className="relative z-10 pe-3 font-mono-tabular dr-phone-meta text-xs text-[var(--text-muted)]">
        {language === 'ar' ? '←' : '→'} <TimeText value={formatMinutes12h((startMin + value) % DAY_MIN, language)} />
      </span>
    </div>
  );
});
