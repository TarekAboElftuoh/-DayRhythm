import React, { useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { haptic } from '../../../services/hapticBridge';
import { DurationStepper } from '../CreateEventTimePicker';

const STEP = 5;
const PX_PER_MIN = 3;
const MAX_MIN = 1435;
const SPRING = { type: 'spring' as const, stiffness: 420, damping: 42, mass: 0.8 };
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const CHIPS: Array<{ label: string; min: number }> = [
  { label: 'فجر', min: 5 * 60 },
  { label: 'صباح', min: 8 * 60 },
  { label: 'ظهر', min: 12 * 60 },
  { label: 'عصر', min: 15 * 60 + 30 },
  { label: 'مغرب', min: 18 * 60 },
  { label: 'مساء', min: 21 * 60 },
];

const clampStep = (min: number) => Math.max(0, Math.min(MAX_MIN, Math.round(min / STEP) * STEP));
const to24 = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Pure-GUI horizontal time ruler (5-min snap, drag/wheel) + time-of-day chips + duration stepper. */
export const HabitTimeRuler: React.FC<{
  time24: string;
  setTime24: (v: string) => void;
  durationMin: number;
  setDurationMin: (v: number) => void;
}> = ({ time24, setTime24, durationMin, setDurationMin }) => {
  const [hh, mm] = time24.split(':').map(Number);
  const committed = clampStep((hh || 0) * 60 + (mm || 0));
  const viewportRef = useRef<HTMLDivElement>(null);
  const vwRef = useRef(320);
  const [vw, setVw] = useState(320);
  const x = useMotionValue(0);
  const draggingRef = useRef(false);
  const committedRef = useRef(committed);
  const commitRef = useRef(setTime24);
  const wheelAccRef = useRef(0);
  const toX = (min: number) => vwRef.current / 2 - min * PX_PER_MIN;

  useEffect(() => { committedRef.current = committed; }, [committed]);
  useEffect(() => { commitRef.current = setTime24; });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    vwRef.current = el.clientWidth;
    setVw(el.clientWidth);
    const ro = new ResizeObserver(() => {
      vwRef.current = el.clientWidth;
      setVw(el.clientWidth);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (draggingRef.current) return;
    const ctrl = animate(x, toX(committed), SPRING);
    return () => ctrl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [committed, vw]);

  const commit = (min: number) => {
    committedRef.current = min;
    commitRef.current(to24(min));
    haptic('tick');
  };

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
      const next = clampStep(committedRef.current + steps * STEP);
      if (next !== committedRef.current) commit(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = clampStep(committedRef.current + (e.key === 'ArrowRight' ? STEP : -STEP));
    if (next !== committedRef.current) commit(next);
  };

  return (
    <div className="space-y-2 rounded-2xl border border-white/10 bg-black p-3">
      <div className="text-center font-mono-tabular text-lg font-bold text-[var(--dr-aqua)]" aria-live="polite">
        {formatTime24To12h(to24(committed), 'ar')}
      </div>
      <div
        ref={viewportRef}
        dir="ltr"
        role="slider"
        tabIndex={0}
        aria-label="وقت العادة"
        aria-valuemin={0}
        aria-valuemax={MAX_MIN}
        aria-valuenow={committed}
        aria-valuetext={formatTime24To12h(to24(committed), 'ar')}
        onKeyDown={onKeyDown}
        className="relative h-14 overflow-hidden rounded-xl border border-white/10 bg-black select-none touch-pan-y cursor-grab active:cursor-grabbing focus:outline-none focus-visible:border-[var(--dr-aqua)]"
      >
        <motion.div
          style={{ x, width: 1440 * PX_PER_MIN }}
          drag="x"
          dragMomentum={false}
          dragElastic={0.06}
          dragConstraints={{ left: toX(MAX_MIN), right: toX(0) }}
          onDragStart={() => { draggingRef.current = true; }}
          onDrag={() => {
            const live = clampStep((vwRef.current / 2 - x.get()) / PX_PER_MIN);
            if (live !== committedRef.current) commit(live);
          }}
          onDragEnd={() => {
            draggingRef.current = false;
            const snapped = clampStep((vwRef.current / 2 - x.get()) / PX_PER_MIN);
            animate(x, toX(snapped), SPRING);
            if (snapped !== committedRef.current) commit(snapped);
          }}
          className="absolute inset-y-0 left-0 h-full touch-pan-y"
        >
          <div
            className="absolute inset-x-0 bottom-0 h-3"
            style={{
              backgroundImage: 'linear-gradient(to right, rgba(255,255,255,0.28) 1px, transparent 1px)',
              backgroundSize: `${STEP * PX_PER_MIN}px 100%`,
            }}
          />
          {HOURS.map((h) => (
            <div key={h} className="absolute top-0 bottom-0" style={{ left: h * 60 * PX_PER_MIN }}>
              <div className="absolute top-0 bottom-0 w-px bg-white/45" />
              <span className="absolute top-1 left-1 whitespace-nowrap text-xs font-mono-tabular text-zinc-400">
                {formatTime24To12h(`${String(h).padStart(2, '0')}:00`, 'ar')}
              </span>
            </div>
          ))}
        </motion.div>
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[var(--dr-aqua)]" />
      </div>

      <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="أوقات سريعة">
        {CHIPS.map((c) => (
          <button
            key={c.label}
            type="button"
            aria-pressed={committed === c.min}
            onClick={() => commit(c.min)}
            className={`px-3 py-1 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
              committed === c.min ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400 hover:text-white'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="flex items-stretch gap-2 pt-1">
        <span className="self-center text-xs text-zinc-500">المدة</span>
        <DurationStepper value={durationMin} onChange={setDurationMin} min={STEP} />
      </div>
    </div>
  );
};
