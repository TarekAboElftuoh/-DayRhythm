import React, { useCallback, useEffect, useRef, useState } from 'react';
import { haptic } from '../../../services/hapticBridge';

const MIN_DAY = 1;
const MAX_DAY = 31;
const STEP = 38;
const DAYS = Array.from({ length: MAX_DAY }, (_, i) => i + 1);
const clampDay = (v: number) => Math.min(MAX_DAY, Math.max(MIN_DAY, v));

/** Pure-GUI day-of-month ruler: drag / wheel / arrow keys, snaps to integer day, magnified centre. RTL: day 1 on the right. */
export const HabitMonthDayGrid: React.FC<{ value: number; onChange: (v: number) => void }> = ({ value, onChange }) => {
  const [pos, setPos] = useState(clampDay(value));
  const posRef = useRef(pos);
  const lastDay = useRef(clampDay(value));
  const drag = useRef<{ x: number; p: number } | null>(null);
  const raf = useRef(0);
  const wheelT = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const move = useCallback((p: number) => {
    const c = Math.min(MAX_DAY, Math.max(MIN_DAY, p));
    posRef.current = c;
    setPos(c);
    const d = Math.round(c);
    if (d !== lastDay.current) {
      lastDay.current = d;
      haptic('tick');
      onChangeRef.current(d);
    }
  }, []);

  const settle = useCallback(() => {
    cancelAnimationFrame(raf.current);
    const step = () => {
      const target = Math.round(posRef.current);
      const diff = target - posRef.current;
      if (Math.abs(diff) < 0.01) { posRef.current = target; setPos(target); return; }
      posRef.current += diff * 0.25;
      setPos(posRef.current);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    if (!drag.current && Math.round(posRef.current) !== value) {
      lastDay.current = clampDay(value);
      posRef.current = clampDay(value);
      setPos(clampDay(value));
    }
  }, [value]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(raf.current);
      move(posRef.current - (e.deltaX || e.deltaY) / 50);
      window.clearTimeout(wheelT.current);
      wheelT.current = window.setTimeout(settle, 120);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(wheelT.current);
      cancelAnimationFrame(raf.current);
    };
  }, [move, settle]);

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    cancelAnimationFrame(raf.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, p: posRef.current };
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (g) move(g.p + (e.clientX - g.x) / STEP);
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    settle();
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const inc = e.key === 'ArrowRight' || e.key === 'ArrowUp';
    const dec = e.key === 'ArrowLeft' || e.key === 'ArrowDown';
    if (!inc && !dec) return;
    e.preventDefault();
    move(Math.round(posRef.current) + (inc ? 1 : -1));
    settle();
  };

  return (
    <div className="rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white px-2 py-3" dir="rtl">
      <div
        ref={rootRef}
        role="slider"
        tabIndex={0}
        aria-label="يوم الشهر"
        aria-valuemin={MIN_DAY}
        aria-valuemax={MAX_DAY}
        aria-valuenow={value}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        className="relative h-[72px] overflow-hidden select-none cursor-ew-resize bg-black [html.theme-sun_&]:bg-white focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)]/50"
        style={{
          touchAction: 'pan-y',
          maskImage: 'linear-gradient(to right, transparent, #000 22%, #000 78%, transparent)',
          WebkitMaskImage: 'linear-gradient(to right, transparent, #000 22%, #000 78%, transparent)',
        }}
      >
        {DAYS.map((d) => {
          const off = d - pos;
          const near = Math.max(0, 1 - Math.abs(off) / 1.6);
          const x = -off * STEP;
          const major = d % 5 === 0 || d === 1;
          return (
            <div
              key={d}
              className="absolute top-0 flex flex-col items-center justify-start"
              style={{ left: '50%', width: STEP, marginLeft: -STEP / 2, transform: `translateX(${x}px)`, willChange: 'transform' }}
            >
              <span
                className="font-mono-tabular font-bold leading-none mt-2"
                style={{
                  fontSize: 14,
                  transform: `scale(${1 + near * 1.1})`,
                  transformOrigin: 'center',
                  color: near > 0.5 ? 'var(--dr-aqua)' : 'var(--text-muted)',
                  opacity: 0.35 + near * 0.65,
                }}
              >
                {d}
              </span>
              <span
                className="mt-[22px] rounded-full"
                style={{
                  width: 1.5,
                  height: major ? 14 : 8,
                  background: near > 0.5 ? 'var(--dr-aqua)' : 'var(--border-locked)',
                }}
              />
            </div>
          );
        })}
        <span className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-0 h-0 border-x-[5px] border-x-transparent border-b-[6px] border-b-[var(--dr-aqua)]" aria-hidden />
      </div>
    </div>
  );
};
