import React, { useRef } from 'react';
import { absoluteValue, relativeValue, clampSnap, type Resolve } from './scrubMath';
import { SCRUB_TRACK_CLS } from './tokens';

export interface ScrubTrackProps {
  value: number;
  min: number;
  max: number;
  step: number;
  /** Total fraction span mapped across the track width (default max). Time uses 1440. */
  span?: number;
  /** px of drag per step in relative mode. */
  pxPerStep?: number;
  /** false → pure absolute pointer mapping (no relative drag). */
  relative?: boolean;
  /** Right edge = min (RTL strips). */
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

/** Pointer-captured scrub track: tap = absolute jump, drag = smooth relative scrub, arrows = ±step. */
export const ScrubTrack: React.FC<ScrubTrackProps> = ({
  value, min, max, step, span, pxPerStep = 7, relative = true, rtl, toValue, resolve, onRelease, onChange, className = '', children, ...aria
}) => {
  const st = useRef<{ x: number; v: number; base: number; moved: boolean } | null>(null);
  const emit = (next: number, prev: number) => {
    const r = resolve ? clampSnap(resolve(prev, next), min, max, step) : next;
    if (r !== prev) onChange(r);
    return r;
  };
  const abs = (e: React.PointerEvent<HTMLDivElement>): number => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    const frac = rtl ? 1 - f : f;
    return toValue ? toValue(frac) : absoluteValue(frac, span ?? max, min, max, step);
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
      className={`${SCRUB_TRACK_CLS} ${className}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const v = emit(abs(e), value);
        st.current = { x: e.clientX, v, base: v, moved: false };
      }}
      onPointerMove={(e) => {
        const s = st.current;
        if (!s) return;
        if (!relative) { s.v = emit(abs(e), s.v); return; }
        const dx = (e.clientX - s.x) * dir;
        if (!s.moved && Math.abs(dx) < MOVE_PX) return;
        if (!s.moved) { s.moved = true; s.x = e.clientX; s.base = s.v; return; }
        s.v = emit(relativeValue(s.base, dx, pxPerStep, step, min, max), s.v);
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
