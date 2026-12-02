import React, { useRef } from 'react';
import { absoluteValue, accelerate, relativeValue, clampSnap, DIRECT_MAX_STEPS, type Resolve } from './scrubMath';
import { SCRUB_TRACK_CLS } from './tokens';

export interface ScrubTrackProps {
  value: number;
  min: number;
  max: number;
  step: number;
  /** Total span mapped across the track width (default max - min). Time uses 1440. */
  span?: number;
  /** px of slow drag per step in velocity mode. */
  pxPerStep?: number;
  /** true → velocity-sensitive relative drag; false → 1:1 track mapping. Default: true above 100 steps. */
  relative?: boolean;
  /** Right edge = min. Only for RTL segmented pickers; sliders stay physical LTR. */
  rtl?: boolean;
  /** Custom absolute fraction→value (overrides default). */
  toValue?: (frac: number) => number;
  resolve?: Resolve;
  /** Fires on pointer release with the final value. */
  onRelease?: (v: number) => void;
  onChange: (next: number) => void;
  className?: string;
  'aria-label'?: string;
  'aria-valuetext'?: string;
  children?: React.ReactNode;
}

const MOVE_PX = 3;

/** Pointer-captured scrub track: tap = absolute jump, drag = 1:1 or velocity scrub, arrows = ±step. */
export const ScrubTrack: React.FC<ScrubTrackProps> = ({
  value, min, max, step, span, pxPerStep = 7, relative = (max - min) / step > DIRECT_MAX_STEPS, rtl, toValue, resolve, onRelease, onChange, className = '', children, ...aria
}) => {
  const st = useRef<{ x: number; t: number; v: number; base: number; acc: number; moved: boolean } | null>(null);
  const emit = (next: number, prev: number) => {
    const r = resolve ? clampSnap(resolve(prev, next), min, max, step) : next;
    if (r !== prev) onChange(r);
    return r;
  };
  const abs = (e: React.PointerEvent<HTMLDivElement>): number => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    const frac = rtl ? 1 - f : f;
    return toValue ? toValue(frac) : absoluteValue(frac, span, min, max, step);
  };
  const dir = rtl ? -1 : 1;
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      {...aria}
      dir={rtl ? 'rtl' : 'ltr'}
      className={`${SCRUB_TRACK_CLS} ${className}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const v = emit(abs(e), value);
        st.current = { x: e.clientX, t: e.timeStamp, v, base: v, acc: 0, moved: false };
      }}
      onPointerMove={(e) => {
        const s = st.current;
        if (!s) return;
        if (!relative) { s.v = emit(abs(e), s.v); return; }
        const dx = e.clientX - s.x;
        if (!s.moved && Math.abs(dx) < MOVE_PX) return;
        const dt = e.timeStamp - s.t;
        s.x = e.clientX;
        s.t = e.timeStamp;
        if (!s.moved) { s.moved = true; s.base = s.v; return; }
        const pxPerUnit = pxPerStep / step;
        s.acc = accelerate(s.acc, dx, dt, (min - s.base) * pxPerUnit, (max - s.base) * pxPerUnit);
        s.v = emit(relativeValue(s.base, s.acc, pxPerStep, step, min, max), s.v);
      }}
      onPointerUp={(e) => {
        const fin = st.current?.v;
        st.current = null;
        if (fin !== undefined) onRelease?.(fin);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={() => { st.current = null; }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const d = (e.key === 'ArrowRight' ? 1 : -1) * dir;
        emit(clampSnap(value + d * step, min, max, step), value);
      }}
    >
      {children}
    </div>
  );
};
