import React, { useEffect, useRef } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';

const STEP = 5; // minutes per snapped step
const PX_PER_MIN = 3; // ruler scale
const MAX_MIN = 1435; // last 5-min slot of the day
const DURATION_MAX = 480; // matches the create-event clamp
const DURATION_PX_PER_STEP = 14; // drag distance per 5-minute step in the stepper
const SPRING = { type: 'spring' as const, stiffness: 420, damping: 42, mass: 0.8 };
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const DURATION_PRESETS: Array<{ value: number; label: string }> = [
  { value: 15, label: '15د' },
  { value: 30, label: '30د' },
  { value: 60, label: '1س' },
];

const clampStep = (min: number) => Math.max(0, Math.min(MAX_MIN, Math.round(min / STEP) * STEP));
const clampDuration = (min: number) => Math.max(0, Math.min(DURATION_MAX, Math.round(min / STEP) * STEP));
const formatDuration = (min: number) => {
  if (min <= 0) return 'بدون';
  if (min < 60) return `${min}د`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}س ${m}د` : `${h}س`;
};

let lastTickAt = 0;
/** Light haptic per snapped step. Native owns vibration: only a bridge method may tick there. */
export function scrubTick() {
  const now = Date.now();
  if (now - lastTickAt < 35) return;
  lastTickAt = now;
  const native = (window as Window & { DayRhythmNative?: { vibrateTick?: () => void } }).DayRhythmNative;
  if (native) {
    try { native.vibrateTick?.(); } catch { /* ignore */ }
    return;
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try { navigator.vibrate(8); } catch { /* ignore */ }
  }
}

/** `− [ بدون ] +` pill: tap steps by 5 min, horizontal drag scrubs by 5 min. */
const DurationStepper: React.FC<{ value: number; onChange: (v: number) => void }> = ({ value, onChange }) => {
  const dragRef = useRef<{ startX: number; startVal: number } | null>(null);

  const setDuration = (next: number) => {
    if (next === value) return;
    onChange(next);
    scrubTick();
  };

  const sideBtn =
    'flex w-9 shrink-0 items-center justify-center text-base font-bold text-zinc-300 hover:text-white cursor-pointer disabled:opacity-30 disabled:cursor-default';

  return (
    <div
      dir="ltr"
      className="flex min-h-[34px] flex-[1.6] items-stretch overflow-hidden rounded-lg border border-white/10 bg-white/[0.02] select-none"
    >
      <button
        type="button"
        aria-label="تقليل المدة"
        disabled={value <= 0}
        onClick={() => setDuration(clampDuration(value - STEP))}
        className={sideBtn}
      >
        −
      </button>
      <div
        role="slider"
        tabIndex={0}
        aria-label="المدة"
        aria-valuemin={0}
        aria-valuemax={DURATION_MAX}
        aria-valuenow={value}
        aria-valuetext={formatDuration(value)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { startX: e.clientX, startVal: value };
        }}
        onPointerMove={(e) => {
          const s = dragRef.current;
          if (!s) return;
          const steps = Math.round((e.clientX - s.startX) / DURATION_PX_PER_STEP);
          setDuration(clampDuration(s.startVal + steps * STEP));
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
          setDuration(clampDuration(value + (e.key === 'ArrowRight' ? STEP : -STEP)));
        }}
        className="flex flex-1 touch-none cursor-ew-resize items-center justify-center font-mono-tabular text-[11px] font-bold text-[#7FFFD4] focus:outline-none focus-visible:bg-white/5"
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

export const CreateEventTimePicker: React.FC<{
  d: DashboardController;
  setEvMinutesOfDay: (totalMin: number) => void;
  scrubbing: boolean;
  setScrubbing: (active: boolean) => void;
}> = ({ d, setEvMinutesOfDay, scrubbing, setScrubbing }) => {
  const { newEventTime24, newEvDuration, setNewEvDuration, newEventConflict } = d;
  const [hh, mm] = newEventTime24.split(':').map(Number);
  const committed = Math.max(0, Math.min(MAX_MIN, (hh || 0) * 60 + (mm || 0)));
  const conflict = newEventConflict.hasConflict;
  const warnTint = scrubbing && conflict;

  const viewportRef = useRef<HTMLDivElement>(null);
  const vwRef = useRef(320);
  const [vw, setVw] = React.useState(320);
  const x = useMotionValue(0);
  const draggingRef = useRef(false);
  const committedRef = useRef(committed);
  const commitRef = useRef(setEvMinutesOfDay);
  const wheelAccRef = useRef(0);

  // Ruler is centred: minute m sits at screen x = vw/2 - (committed - m) * PX_PER_MIN.
  const toX = (min: number) => vwRef.current / 2 - min * PX_PER_MIN;

  useEffect(() => {
    committedRef.current = committed;
  }, [committed]);

  useEffect(() => {
    commitRef.current = setEvMinutesOfDay;
  });

  // Measure the viewport so the centre indicator stays centred on resize.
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

  // Centre on the current/selected time on open and follow external changes (presets, conflict "تطبيق").
  useEffect(() => {
    if (draggingRef.current) return;
    const ctrl = animate(x, toX(committed), SPRING);
    return () => ctrl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [committed, vw]);

  const commit = (min: number) => {
    committedRef.current = min;
    commitRef.current(min);
    scrubTick();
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
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    const next = clampStep(committedRef.current + dir * STEP);
    if (next !== committedRef.current) {
      commit(next);
      animate(x, toX(next), SPRING);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-white/[0.08] bg-black/40 p-3">
      <div className="text-center font-mono-tabular text-base font-bold text-[#7FFFD4]" aria-live="polite">
        {formatTime24To12h(newEventTime24, 'ar')}
      </div>

      <div className="relative">
        <div
          ref={viewportRef}
          dir="ltr"
          role="slider"
          tabIndex={0}
          aria-label="الوقت"
          aria-valuemin={0}
          aria-valuemax={MAX_MIN}
          aria-valuenow={committed}
          aria-valuetext={formatTime24To12h(newEventTime24, 'ar')}
          onKeyDown={onKeyDown}
          className={`relative h-14 overflow-hidden rounded-lg border bg-black/60 select-none touch-pan-y cursor-grab active:cursor-grabbing focus:outline-none focus-visible:border-[#7FFFD4] ${
            warnTint ? 'border-amber-400/70' : 'border-white/10'
          }`}
        >
          <motion.div
            style={{ x, width: 1440 * PX_PER_MIN }}
            drag="x"
            dragMomentum={false}
            dragElastic={0.06}
            dragConstraints={{ left: toX(MAX_MIN), right: toX(0) }}
            onDragStart={() => {
              draggingRef.current = true;
              setScrubbing(true);
            }}
            onDrag={() => {
              const live = clampStep((vwRef.current / 2 - x.get()) / PX_PER_MIN);
              if (live !== committedRef.current) commit(live);
            }}
            onDragEnd={() => {
              draggingRef.current = false;
              setScrubbing(false);
              const snapped = clampStep((vwRef.current / 2 - x.get()) / PX_PER_MIN);
              animate(x, toX(snapped), SPRING);
              if (snapped !== committedRef.current) commit(snapped);
            }}
            className="absolute inset-y-0 left-0 h-full touch-pan-y"
          >
            {/* minor ticks every STEP minutes */}
            <div
              className="absolute inset-x-0 bottom-0 h-3"
              style={{
                backgroundImage: 'linear-gradient(to right, rgba(255,255,255,0.28) 1px, transparent 1px)',
                backgroundSize: `${STEP * PX_PER_MIN}px 100%`,
              }}
            />
            {/* hour marks + labels */}
            {HOURS.map((h) => (
              <div key={h} className="absolute top-0 bottom-0" style={{ left: h * 60 * PX_PER_MIN }}>
                <div className="absolute top-0 bottom-0 w-px bg-white/45" />
                <span className="absolute top-1 left-1 whitespace-nowrap text-[9px] font-mono-tabular text-zinc-400">
                  {formatTime24To12h(`${String(h).padStart(2, '0')}:00`, 'ar')}
                </span>
              </div>
            ))}
          </motion.div>

          {/* fixed centre needle: tints amber while scrubbing over a conflicting slot */}
          <div
            className={`pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors duration-100 ${
              warnTint
                ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
                : 'bg-[#7FFFD4] shadow-[0_0_8px_rgba(127,255,212,0.6)]'
            }`}
          />
        </div>
      </div>

      {/* Duration row: stepper pill + 3 presets, one symmetrical line */}
      <div className="flex items-stretch gap-1.5 pt-1">
        <DurationStepper value={newEvDuration} onChange={setNewEvDuration} />
        {DURATION_PRESETS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setNewEvDuration(opt.value)}
            className={`flex flex-1 items-center justify-center rounded-lg border min-h-[34px] text-[11px] font-semibold cursor-pointer transition-colors ${
              newEvDuration === opt.value
                ? 'border-[#7FFFD4] bg-[#7FFFD4]/15 text-[#7FFFD4]'
                : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
};
