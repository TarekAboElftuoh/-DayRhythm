import React, { useEffect, useRef, useState } from 'react';
import { animate, m, useDragControls, useMotionValue } from 'framer-motion';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h, formatTime24To12h } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';
import { TimeText } from '../ui/TimeText';
import { canStartHorizontalGesture } from '../../utils/edgeGuard';

export const DAY_MIN = 1440;
export const MAX_START = 1435; // last 5-min slot of the day
export const STEP = 5; // minutes per snapped step (start time and duration)
export const DUR_MIN = 5;
export const DUR_MAX = 480;

const PX_PER_MIN = 3; // scrubber ruler scale
const LABEL_PX = 62; // an hour label with its gap
const SCRUB_SPRING = { type: 'spring' as const, stiffness: 420, damping: 42, mass: 0.8 };
const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Ruler offset, from the centre needle, that puts a minute under it. */
const toX = (min: number) => -min * PX_PER_MIN;
const snapStart = (m: number) => Math.max(0, Math.min(MAX_START, Math.round(m / STEP) * STEP));

export interface Span {
  s: number;
  e: number;
}

/** Splits [start, start + duration) into one or two in-day spans (midnight wrap). */
export function toSpans(startMin: number, durationMin: number): Span[] {
  const s = ((Math.round(startMin) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const e = s + Math.max(0, durationMin);
  return e <= DAY_MIN ? [{ s, e }] : [{ s, e: DAY_MIN }, { s: 0, e: e - DAY_MIN }];
}

/**
 * Horizontal start-time scrubber. The needle is fixed at the centre; the ruler moves under it.
 * Busy events paint amber, locked blocks (prayers, sleep) paint red, so the user can scrub out of a conflict.
 */
export const TimeScrubber = React.memo(function TimeScrubber({
  startMin,
  language,
  conflict,
  busy,
  locked,
  onChange,
  onScrubbing,
}: {
  startMin: number;
  language: AppLanguage;
  conflict: boolean;
  busy: Span[];
  locked: Span[];
  onChange: (min: number) => void;
  onScrubbing?: (scrubbing: boolean) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [vw, setVw] = useState(320);
  // Measured from the centre, so the ruler is on its time from the first frame at any width.
  // Starting elsewhere and springing there threw it up to 4,000px past on every open.
  const x = useMotionValue(toX(startMin));
  const dragControls = useDragControls();
  const draggingRef = useRef(false);
  const liveRef = useRef(startMin);
  const onChangeRef = useRef(onChange);
  const onScrubbingRef = useRef(onScrubbing);
  const wheelAccRef = useRef(0);

  const minuteAtCentre = () => snapStart(-x.get() / PX_PER_MIN);

  useEffect(() => {
    liveRef.current = startMin;
    onChangeRef.current = onChange;
    onScrubbingRef.current = onScrubbing;
  });

  useEffect(
    () => () => {
      if (draggingRef.current) onScrubbingRef.current?.(false);
    },
    []
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setVw(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Follow external changes (a suggestion) without fighting an active drag.
  useEffect(() => {
    if (draggingRef.current) return;
    const ctrl = animate(x, toX(startMin), SCRUB_SPRING);
    return () => ctrl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startMin]);

  // Dedupe by value: a tick fires only when the snapped minute actually changes.
  const commit = (next: number) => {
    if (next === liveRef.current) return;
    liveRef.current = next;
    onChangeRef.current(next);
    haptic('tick');
  };

  // Mouse wheel / trackpad: accumulate small deltas, step once per STEP.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!delta) return;
      e.preventDefault();
      wheelAccRef.current += delta / (PX_PER_MIN * 3);
      const steps = Math.trunc(wheelAccRef.current / STEP);
      if (!steps) return;
      wheelAccRef.current -= steps * STEP;
      commit(snapStart(liveRef.current + steps * STEP));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    commit(snapStart(liveRef.current + (e.key === 'ArrowRight' ? STEP : -STEP)));
  };

  return (
    <div
      ref={viewportRef}
      dir="ltr"
      role="slider"
      tabIndex={0}
      aria-label="وقت البداية"
      aria-valuemin={0}
      aria-valuemax={MAX_START}
      aria-valuenow={startMin}
      aria-valuetext={formatMinutes12h(startMin, language)}
      onKeyDown={onKeyDown}
      className={`dr-press relative h-14 overflow-hidden rounded-xl border bg-well select-none touch-pan-y cursor-grab active:cursor-grabbing focus:outline-none focus-visible:border-[var(--dr-aqua)] focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)]/70 ${
        conflict ? 'border-amber-400/60' : 'border-hairline'
      }`}
    >
      <m.div
        style={{ x, width: DAY_MIN * PX_PER_MIN }}
        drag="x"
        dragListener={false}
        dragControls={dragControls}
        onPointerDown={(e) => { if (canStartHorizontalGesture(e)) dragControls.start(e); }}
        dragMomentum={false}
        dragElastic={0.06}
        dragConstraints={{ left: toX(MAX_START), right: toX(0) }}
        onDragStart={() => {
          draggingRef.current = true;
          onScrubbingRef.current?.(true);
        }}
        onDrag={() => commit(minuteAtCentre())}
        onDragEnd={() => {
          draggingRef.current = false;
          onScrubbingRef.current?.(false);
          const snapped = minuteAtCentre();
          animate(x, toX(snapped), SCRUB_SPRING);
          commit(snapped);
        }}
        className="absolute inset-y-0 left-1/2 h-full touch-pan-y"
      >
        {locked.map((sp, i) => (
          <div
            key={`lk-${i}`}
            className="absolute top-0 bottom-0 bg-rose-400/25"
            style={{ left: sp.s * PX_PER_MIN, width: Math.max(1, (sp.e - sp.s) * PX_PER_MIN) }}
          />
        ))}
        {busy.map((sp, i) => (
          <div
            key={`bz-${i}`}
            className="absolute top-0 bottom-0 bg-amber-400/20"
            style={{ left: sp.s * PX_PER_MIN, width: Math.max(1, (sp.e - sp.s) * PX_PER_MIN) }}
          />
        ))}
        {/* minor ticks every STEP minutes */}
        <div
          className="absolute inset-x-0 bottom-0 h-3"
          style={{
            backgroundImage: 'linear-gradient(to right, color-mix(in srgb, var(--text-primary) 28%, transparent) 1px, transparent 1px)',
            backgroundSize: `${STEP * PX_PER_MIN}px 100%`,
          }}
        />
        {HOURS.map((h) => {
          // An hour close to the right edge puts its label before the line, so it is never cut.
          const room = vw / 2 - (h * 60 - startMin) * PX_PER_MIN;
          return (
          <div key={h} className="absolute top-0 bottom-0" style={{ left: h * 60 * PX_PER_MIN }}>
            <div className="absolute top-0 bottom-0 w-px bg-ink/45" />
            <span className={`absolute top-1 ${room >= 0 && room < LABEL_PX ? 'right-1' : 'left-1'} whitespace-nowrap dr-phone-meta text-xs font-mono-tabular text-[var(--text-muted)]`}>
              <TimeText value={formatTime24To12h(`${String(h).padStart(2, '0')}:00`, 'ar')} />
            </span>
          </div>
          );
        })}
      </m.div>

      {/* fixed centre needle: amber while the selected start sits in a conflict */}
      <div
        className={`pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors duration-100 ${
          conflict ? 'bg-amber-400' : 'bg-[var(--dr-aqua)]'
        }`}
      />
    </div>
  );
});
