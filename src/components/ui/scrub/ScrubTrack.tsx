import React, { useRef } from 'react';
import {
  absoluteValue, canFineScrub, clampSnap, fineEngaged, fineFrac, fineValue, offTrack, pointerRatio, resolveStep, type Resolve,
} from './scrubMath';
import { SCRUB_TRACK_CLS } from './tokens';

export interface ScrubTrackProps {
  value: number;
  min: number;
  max: number;
  step: number;
  /** Total span mapped across the track width (default max - min). Time uses 1440. */
  span?: number;
  /** Right edge = min. Only for RTL segmented pickers; sliders stay physical LTR. */
  rtl?: boolean;
  /** Custom absolute fraction→value. Fine-scrub requires `fromValue`. */
  toValue?: (frac: number) => number;
  /** Inverse of `toValue` (value→fraction [0, 1]) enabling fine-scrub on custom scales. */
  fromValue?: (v: number) => number;
  resolve?: Resolve;
  /** Fires on pointer release with the final value. */
  onRelease?: (v: number) => void;
  onChange: (next: number) => void;
  className?: string;
  'aria-label'?: string;
  'aria-valuetext'?: string;
  children?: React.ReactNode;
}

/** Pointer-captured scrub track: 1:1 absolute tap/drag, vertical pull-away = fine scrub, arrows = ±step. */
export const ScrubTrack: React.FC<ScrubTrackProps> = ({
  value, min, max, step, span, rtl, toValue, fromValue, resolve, onRelease, onChange, className = '', children, ...aria
}) => {
  const st = useRef<{ v: number; fine: { x: number; v: number; f: number } | null } | null>(null);
  const emit = (next: number, prev: number) => {
    const r = resolveStep(prev, next, min, max, step, resolve);
    if (r !== prev) onChange(r);
    return r;
  };
  const abs = (clientX: number, rect: DOMRect): number => {
    const f = pointerRatio(clientX, rect);
    const frac = rtl ? 1 - f : f;
    return toValue ? toValue(frac) : absoluteValue(frac, min, max, step, span);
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
        const v = emit(abs(e.clientX, e.currentTarget.getBoundingClientRect()), value);
        st.current = { v, fine: null };
      }}
      onPointerMove={(e) => {
        const s = st.current;
        if (!s) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (canFineScrub(rtl, Boolean(toValue), Boolean(fromValue)) && fineEngaged(!!s.fine, offTrack(e.clientY, rect))) {
          s.fine ??= { x: e.clientX, v: s.v, f: fromValue ? fromValue(s.v) : 0 };
          const next = toValue
            ? toValue(fineFrac(s.fine.f, e.clientX - s.fine.x, rect.width))
            : fineValue(s.fine.v, e.clientX - s.fine.x, rect.width, min, max, step, span);
          s.v = emit(next, s.v);
          return;
        }
        s.fine = null;
        s.v = emit(abs(e.clientX, rect), s.v);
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
