import React from 'react';
import { motion } from 'framer-motion';
import { anchorHit, nudgeAfterAnchor, type AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';
import { formatHourRulerLabel } from '../timeline/types';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { PillSegment } from '../ui/scrub/PillSegment';
import { AnchorWhisper } from '../ui/scrub/AnchorWhisper';
import { MAX_TIME_MIN, QUICK_DATES, TIME_PX, TIME_STEP, minutesToTime, timeToMinutes } from './taskScrub';

/** Horizontal date scrub strip. `dates[i]` is the ISO for QUICK_DATES[i] ('' = no date). RTL: first = right. */
export const DateScrubTrack: React.FC<{ dates: string[]; value: string; onChange: (iso: string) => void }> = ({ dates, value, onChange }) => {
  const len = QUICK_DATES.length;
  const idx = dates.indexOf(value);
  return (
    <ScrubTrack
      value={Math.max(0, idx)}
      min={0}
      max={len - 1}
      step={1}
      relative={false}
      rtl
      toValue={(f) => Math.min(len - 1, Math.floor(f * len))}
      onChange={(i) => { if (dates[i] !== value) { onChange(dates[i]); haptic('tick'); } }}
      aria-label="التاريخ"
      className="relative flex h-11 rounded-full"
    >
      <div dir="rtl" className="flex h-full w-full items-center">
        <PillSegment labels={QUICK_DATES.map((c) => c.label)} index={idx} layoutId="task-date-scrub-thumb" />
      </div>
    </ScrubTrack>
  );
};

/** Smooth relative time-of-day scrub in 5-min steps + quick clear. */
export const TimeScrubTrack: React.FC<{ value: string; onChange: (t: string) => void; anchors?: AnchorLike[] }> = ({ value, onChange, anchors }) => {
  const min = value ? timeToMinutes(value) : 0;
  const pct = (min / 1440) * 100;
  // Advisory only: whisper while the selected minute sits inside a prayer/sleep anchor. Never blocks saving.
  const hit = value && anchors ? anchorHit(min, anchors) : null;
  const nudged = hit && anchors ? nudgeAfterAnchor(min, anchors, TIME_STEP) : null;
  const whisper = hit ? (hit.kind === 'prayer' ? `🕌 وقت صلاة ${hit.labelAr ?? ''}`.trim() : '😴 وقت النوم') : '';
  return (
    <div>
    <div className="flex items-center gap-2" dir="ltr">
      <ScrubTrack
        value={min}
        min={0}
        max={MAX_TIME_MIN}
        step={TIME_STEP}
        span={1440}
        pxPerStep={TIME_PX}
        onChange={(m) => { onChange(minutesToTime(m)); haptic('tick'); }}
        aria-label="الوقت"
        aria-valuetext={value ? formatTime24To12h(value, 'ar') : ''}
        className="relative h-11 flex-1 rounded-full"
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
            {formatHourRulerLabel(h, 'ar')}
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
      </ScrubTrack>
      <button
        type="button"
        onClick={() => { if (value) { onChange(''); haptic('tick'); } else { onChange('09:00'); haptic('tick'); } }}
        className={`min-h-[44px] min-w-[44px] rounded-full border text-xs font-medium cursor-pointer ${value ? 'border-white/[0.1] text-zinc-400' : 'border-[var(--dr-aqua)]/40 text-[var(--dr-aqua)]'}`}
        aria-label={value ? 'مسح الوقت' : 'تحديد وقت'}
      >
        {value ? 'مسح' : 'وقت'}
      </button>
    </div>
    <AnchorWhisper
      show={!!hit}
      text={whisper}
      onNudge={nudged !== null ? () => { onChange(minutesToTime(nudged)); haptic('tick'); } : undefined}
    />
    </div>
  );
};
