import React, { useMemo } from 'react';
import { m } from 'framer-motion';
import { anchorHit, nudgeAfterAnchor, type AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { formatMinutes12h, formatTime24To12h } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { SCRUB_SPRING } from '../ui/scrub/tokens';
import { AnchorWhisper } from '../ui/scrub/AnchorWhisper';
import { BusyBands } from './BusyBands';
import { sheetChip } from './sheet/taskSheetTokens';
import { buildSleepScale, sleepSegments } from './sleepScale';
import { MAX_TIME_MIN, QUICK_DATES, TIME_STEP, dateTrackIndex, minutesToTime, snapTime, timeToMinutes, type BusySpan } from './taskScrub';
import { TimeText } from '../ui/TimeText';

/** Scale ends may run past midnight. */
const edgeClock = (min: number) => formatMinutes12h(((Math.round(min) % 1440) + 1440) % 1440, 'ar');

const LAST_DATE_INDEX = QUICK_DATES.length - 1;

/** Horizontal date scrub strip. `dates[i]` is the ISO for QUICK_DATES[i] ('' = no date). RTL: first = right. */
export const DateScrubTrack: React.FC<{ dates: string[]; value: string; onChange: (iso: string) => void }> = ({ dates, value, onChange }) => {
  const { index, customLabel } = dateTrackIndex(dates, value);
  return (
    <div dir="rtl" className="space-y-1">
      {/* Include the custom-date position so every quick date is selectable. */}
      <ScrubTrack
        value={index}
        min={index < 0 ? -1 : 0}
        max={LAST_DATE_INDEX}
        step={1}
        rtl
        toValue={(f) => Math.min(LAST_DATE_INDEX, Math.floor(f * (QUICK_DATES.length + 1)))}
        onChange={(i) => { if (dates[i] !== undefined && dates[i] !== value) { onChange(dates[i]); haptic('tick'); } }}
        aria-label="التاريخ"
        aria-valuetext={customLabel ?? QUICK_DATES[index]?.label}
        className="dr-press relative flex min-h-11 w-full rounded-xl border-transparent bg-transparent! focus-visible:outline-[var(--dr-aqua)]"
      >
        {QUICK_DATES.map(({ label }, i) => (
          <div key={label} className={`relative flex min-w-0 items-center justify-center text-center ${i === LAST_DATE_INDEX ? 'flex-[1.9_1_0%]' : i === 0 ? 'flex-[1.35_1_0%]' : i === LAST_DATE_INDEX - 1 ? 'flex-[1.1_1_0%]' : 'flex-1'}`}>
            {i === index ? (
              <m.span
                layoutId="task-date-scrub-thumb"
                transition={SCRUB_SPRING}
                className="absolute inset-y-0 inset-x-0.5 rounded-xl border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15"
              />
            ) : (
              <span className="absolute inset-y-0 inset-x-0.5 rounded-xl border border-[var(--border-locked)]" />
            )}
            <span className={`relative max-w-full truncate px-1.5 whitespace-nowrap dr-phone-meta text-[11px] font-medium leading-snug ${i === index ? 'text-[var(--sun-accent-ink,var(--dr-aqua))]' : 'text-[var(--text-muted)]'}`}>
              {label}
            </span>
          </div>
        ))}
      </ScrubTrack>
      {customLabel && (
        <span className="inline-flex min-h-11 items-center rounded-xl border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 px-2 dr-phone-meta text-[11px] font-medium text-[var(--dr-aqua)]">
          <bdi dir="ltr">{customLabel}</bdi>
        </span>
      )}
    </div>
  );
};

/** Sleep-compressed time-of-day scrub in 5-min steps + quick clear. */
export const TimeScrubTrack: React.FC<{ value: string; onChange: (t: string) => void; anchors?: AnchorLike[]; busy?: BusySpan[] }> = ({ value, onChange, anchors, busy }) => {
  const scale = useMemo(() => buildSleepScale(sleepSegments(anchors)), [anchors]);
  const min = snapTime(timeToMinutes(value));
  const pct = scale.minToFrac(min) * 100;
  // Advisory only: whisper while the selected minute sits inside a prayer/sleep anchor. Never blocks saving.
  const hit = value && anchors ? anchorHit(min, anchors) : null;
  const nudged = hit && anchors ? nudgeAfterAnchor(min, anchors, TIME_STEP) : null;
  const whisper = hit ? (hit.kind === 'prayer' ? `وقت صلاة ${hit.labelAr ?? ''}`.trim() : 'وقت النوم') : '';
  return (
    <div>
      <div className="flex items-center gap-2">
        <ScrubTrack
          value={min}
          min={0}
          max={MAX_TIME_MIN}
          step={TIME_STEP}
          toValue={scale.fracToMin}
          fromValue={scale.minToFrac}
          onChange={(m) => { onChange(minutesToTime(m)); haptic('tick'); }}
          onRelease={(m) => { if (!value && m === 0) onChange('00:00'); }}
          aria-label="الوقت"
          aria-valuetext={value ? formatTime24To12h(value, 'ar') : 'لم يُحدد الوقت'}
          className="dr-press relative h-11 flex-1 rounded-xl border-[var(--border-locked)]"
        >
          {/* Own clip layer: bands and thumb stay inside the capsule; the shared slider is untouched. */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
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
              className="pointer-events-none absolute bottom-1 whitespace-nowrap dr-phone-meta text-xs text-[var(--text-muted)]"
              style={{ left: `clamp(6px, ${scale.minToFrac(scale.wakeMin) * 100}%, calc(100% - 54px))`, transform: 'translateX(6px)' }}
            >
              <TimeText value={edgeClock(scale.wakeMin)} />
            </span>
          )}
          {scale.bedMin !== null && (
            <span
              className="pointer-events-none absolute bottom-1 whitespace-nowrap dr-phone-meta text-xs text-[var(--text-muted)]"
              style={{ left: `clamp(58px, ${scale.minToFrac(scale.bedMin) * 100}%, calc(100% - 6px))`, transform: 'translateX(calc(-100% - 6px))' }}
            >
              <TimeText value={edgeClock(scale.bedMin)} />
            </span>
          )}
          <span className="pointer-events-none absolute inset-x-0 top-1 text-center font-mono-tabular dr-phone-meta text-xs font-semibold text-[var(--dr-aqua)]">
            {value ? <TimeText value={formatTime24To12h(value, 'ar')} /> : ''}
          </span>
        </ScrubTrack>
        <button
          type="button"
          onClick={() => { onChange(value ? '' : '09:00'); haptic('tick'); }}
          className={sheetChip(false)}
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
