import React, { useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { anchorHit, nudgeAfterAnchor, type AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';
import { MAX_TIME_MIN, QUICK_DATES, minutesToTime, snapTime, timeToMinutes } from './taskScrub';

/** Absolute pointer→fraction mapping on a pointer-captured track (touch-none). */
function useTrack(onFrac: (frac: number) => void) {
  const down = useRef(false);
  const read = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onFrac(Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))));
  };
  return {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      down.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      read(e);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => { if (down.current) read(e); },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      down.current = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    },
    onPointerCancel: () => { down.current = false; },
  };
}

/** Horizontal date scrub strip. `dates[i]` is the ISO for QUICK_DATES[i] ('' = no date). RTL: first = right. */
export const DateScrubTrack: React.FC<{ dates: string[]; value: string; onChange: (iso: string) => void }> = ({ dates, value, onChange }) => {
  const len = QUICK_DATES.length;
  const idx = dates.indexOf(value);
  const track = useTrack((frac) => {
    const i = Math.min(len - 1, Math.floor((1 - frac) * len));
    if (dates[i] !== value) { onChange(dates[i]); haptic('tick'); }
  });
  return (
    <div
      {...track}
      dir="rtl"
      role="slider"
      aria-label="التاريخ"
      aria-valuemin={0}
      aria-valuemax={len - 1}
      aria-valuenow={Math.max(0, idx)}
      className="relative flex h-11 touch-none select-none items-center rounded-full border border-white/[0.07] bg-black"
    >
      {QUICK_DATES.map((c, i) => (
        <div key={c.label} className="relative flex h-full flex-1 items-center justify-center">
          {i === idx && (
            <motion.span
              layoutId="task-date-scrub-thumb"
              transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              className="absolute inset-0.5 rounded-full border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15"
            />
          )}
          <span className={`relative z-10 whitespace-nowrap text-[11px] font-medium ${i === idx ? 'text-[var(--dr-aqua)]' : 'text-zinc-500'}`}>
            {c.label}
          </span>
        </div>
      ))}
    </div>
  );
};

/** Smooth time-of-day slide in 15-min steps + quick clear. */
export const TimeScrubTrack: React.FC<{ value: string; onChange: (t: string) => void; anchors?: AnchorLike[] }> = ({ value, onChange, anchors }) => {
  const min = value ? timeToMinutes(value) : 0;
  const pct = (min / MAX_TIME_MIN) * 100;
  const track = useTrack((frac) => {
    const next = minutesToTime(snapTime(frac * 1440));
    if (next !== value) { onChange(next); haptic('tick'); }
  });
  // Advisory only: whisper while the selected minute sits inside a prayer/sleep anchor. Never blocks saving.
  const hit = value && anchors ? anchorHit(min, anchors) : null;
  const nudged = hit && anchors ? nudgeAfterAnchor(min, anchors) : null;
  const whisper = hit ? (hit.kind === 'prayer' ? `🕌 وقت صلاة ${hit.labelAr ?? ''}`.trim() : '😴 وقت النوم') : '';
  return (
    <div>
    <div className="flex items-center gap-2" dir="ltr">
      <div
        {...track}
        role="slider"
        aria-label="الوقت"
        aria-valuemin={0}
        aria-valuemax={MAX_TIME_MIN}
        aria-valuenow={min}
        className="relative h-11 flex-1 touch-none select-none rounded-full border border-white/[0.07] bg-black"
      >
        {anchors?.map((a, i) => (
          <span
            key={`${a.kind}-${a.startMin}-${i}`}
            className="pointer-events-none absolute inset-y-0 bg-amber-400/5"
            style={{ left: `${(a.startMin / 1440) * 100}%`, width: `${((a.endMin - a.startMin) / 1440) * 100}%` }}
          />
        ))}
        {[0, 6, 12, 18].map((h) => (
          <span key={h} className="pointer-events-none absolute bottom-1 text-[9px] font-mono-tabular text-zinc-600" style={{ left: `${(h / 24) * 100}%`, transform: 'translateX(6px)' }}>
            {h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`}
          </span>
        ))}
        {value && (
          <motion.span
            animate={{ left: `${pct}%` }}
            transition={{ type: 'spring', stiffness: 600, damping: 40 }}
            className="pointer-events-none absolute top-1 bottom-1 w-1 -translate-x-1/2 rounded-full bg-[var(--dr-aqua)] shadow-[0_0_8px_var(--dr-aqua)]"
          />
        )}
        <span className="pointer-events-none absolute inset-x-0 top-1 text-center font-mono-tabular text-xs font-bold text-[var(--dr-aqua)]">
          {value ? formatTime24To12h(value, 'ar') : ''}
        </span>
      </div>
      <button
        type="button"
        onClick={() => { if (value) { onChange(''); haptic('tick'); } else { onChange('09:00'); haptic('tick'); } }}
        className={`min-h-[44px] min-w-[44px] rounded-full border text-xs font-medium cursor-pointer ${value ? 'border-white/[0.1] text-zinc-400' : 'border-[var(--dr-aqua)]/40 text-[var(--dr-aqua)]'}`}
        aria-label={value ? 'مسح الوقت' : 'تحديد وقت'}
      >
        {value ? 'مسح' : 'وقت'}
      </button>
    </div>
    <AnimatePresence initial={false}>
      {hit && (
        <motion.button
          key="anchor-whisper"
          type="button"
          dir="rtl"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.15 }}
          disabled={nudged === null}
          onClick={() => { if (nudged !== null) { onChange(minutesToTime(nudged)); haptic('tick'); } }}
          className="mt-1 block w-full cursor-pointer text-start text-[10px] text-amber-400/80 disabled:cursor-default"
        >
          {whisper}{nudged !== null ? ' · انقل بعدها ←' : ''}
        </motion.button>
      )}
    </AnimatePresence>
    </div>
  );
};
