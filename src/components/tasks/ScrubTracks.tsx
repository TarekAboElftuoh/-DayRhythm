import React, { useMemo } from 'react';
import { anchorHit, nudgeAfterAnchor, type AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { PillSegment } from '../ui/scrub/PillSegment';
import { AnchorWhisper } from '../ui/scrub/AnchorWhisper';
import { BusyBands } from './BusyBands';
import { buildSleepScale, shortClockAr, sleepSegments } from './sleepScale';
import { MAX_TIME_MIN, QUICK_DATES, TIME_STEP, dateTrackIndex, minutesToTime, timeToMinutes, type BusySpan } from './taskScrub';

/** Horizontal date scrub strip. `dates[i]` is the ISO for QUICK_DATES[i] ('' = no date). RTL: first = right. */
export const DateScrubTrack: React.FC<{ dates: string[]; value: string; onChange: (iso: string) => void }> = ({ dates, value, onChange }) => {
  const len = QUICK_DATES.length;
  const { index, customLabel } = dateTrackIndex(dates, value);
  return (
    <div dir="rtl" className="flex items-center gap-1">
      {/* -1 on a custom date, so every pill ("بدون موعد" included) registers as a change. */}
      <ScrubTrack
        value={index}
        min={0}
        max={len - 1}
        step={1}
        rtl
        toValue={(f) => Math.min(len - 1, Math.floor(f * len))}
        onChange={(i) => { if (dates[i] !== undefined && dates[i] !== value) { onChange(dates[i]); haptic('tick'); } }}
        aria-label="التاريخ"
        aria-valuetext={customLabel ?? QUICK_DATES[index]?.label}
        className="relative flex h-11 min-w-0 flex-1 rounded-full"
      >
        <div dir="rtl" className="flex h-full w-full items-center">
          <PillSegment labels={QUICK_DATES.map((c) => c.label)} index={index} layoutId="task-date-scrub-thumb" />
        </div>
      </ScrubTrack>
      {customLabel && (
        <span className="flex h-10 shrink-0 items-center rounded-full border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 px-2 text-[11px] font-medium text-[var(--dr-aqua)]">
          <bdi dir="ltr">{customLabel}</bdi>
        </span>
      )}
    </div>
  );
};

/** Sleep-compressed time-of-day scrub in 5-min steps + quick clear. */
export const TimeScrubTrack: React.FC<{ value: string; onChange: (t: string) => void; anchors?: AnchorLike[]; busy?: BusySpan[] }> = ({ value, onChange, anchors, busy }) => {
  const scale = useMemo(() => buildSleepScale(sleepSegments(anchors)), [anchors]);
  const min = value ? timeToMinutes(value) : 0;
  const pct = scale.minToFrac(min) * 100;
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
          toValue={scale.fracToMin}
          fromValue={scale.minToFrac}
          onChange={(m) => { onChange(minutesToTime(m)); haptic('tick'); }}
          aria-label="الوقت"
          aria-valuetext={value ? formatTime24To12h(value, 'ar') : ''}
          className="relative h-11 flex-1 rounded-full"
        >
          {/* Own clip layer: bands and thumb stay inside the capsule; the shared slider is untouched. */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
            <BusyBands anchors={anchors} busy={busy} minToFrac={scale.minToFrac} />
            {scale.seams.map((m) => (
              <span
                key={`seam-${m}`}
                className="absolute inset-y-2 w-px bg-[var(--border-subtle)]"
                style={{ left: `${scale.minToFrac(m) * 100}%` }}
              />
            ))}
            {value && (
              // Held 8px off the ends so the rounded clip never swallows it at 00:00 / 23:55.
              <span
                style={{ left: `clamp(8px, ${pct}%, calc(100% - 8px))` }}
                className="absolute top-1 bottom-1 w-1 -translate-x-1/2 rounded-full bg-[var(--dr-aqua)]"
              />
            )}
          </span>
          {scale.wakeMin !== null && (
            <span
              className="pointer-events-none absolute bottom-0.5 text-[10px] tracking-normal text-[var(--text-muted)]"
              style={{ left: `${scale.minToFrac(scale.wakeMin) * 100}%`, transform: 'translateX(4px)' }}
            >
              <bdi dir="ltr">{shortClockAr(scale.wakeMin)}</bdi>
            </span>
          )}
          {scale.bedMin !== null && (
            <span
              className="pointer-events-none absolute bottom-0.5 text-[10px] tracking-normal text-[var(--text-muted)]"
              style={{ left: `${scale.minToFrac(scale.bedMin) * 100}%`, transform: 'translateX(calc(-100% - 4px))' }}
            >
              <bdi dir="ltr">{shortClockAr(scale.bedMin)}</bdi>
            </span>
          )}
          <span className="pointer-events-none absolute inset-x-0 top-1 text-center font-mono-tabular text-xs font-bold text-[var(--dr-aqua)]">
            {value ? formatTime24To12h(value, 'ar') : ''}
          </span>
        </ScrubTrack>
        <button
          type="button"
          onClick={() => { if (value) { onChange(''); haptic('tick'); } else { onChange('09:00'); haptic('tick'); } }}
          className={`min-h-[44px] min-w-[44px] rounded-full border text-xs font-medium cursor-pointer ${value ? 'border-[var(--border-subtle)] text-[var(--text-muted)]' : 'border-[var(--dr-aqua)]/40 text-[var(--dr-aqua)]'}`}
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
