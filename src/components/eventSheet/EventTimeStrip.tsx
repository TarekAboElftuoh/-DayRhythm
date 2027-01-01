import React, { useMemo } from 'react';
import { Clock } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { DAY_MIN, MAX_START, STEP, type Span } from '../timeline/TimeScrubber';
import { buildSleepScale, sleepSegments } from '../tasks/sleepScale';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { DurationChips, type DurationMinFloor } from './DurationChips';
import { eventSheetBorder, eventSheetSurface, eventSheetTokens } from './eventSheetTokens';
import { TimeText } from '../ui/TimeText';

const edgeClock = (min: number, language: AppLanguage) =>
  formatMinutes12h(((Math.round(min) % DAY_MIN) + DAY_MIN) % DAY_MIN, language);

const spanStyle = (sp: Span, minToFrac: (m: number) => number): React.CSSProperties => {
  const f0 = minToFrac(sp.s);
  const f1 = minToFrac(Math.min(DAY_MIN, sp.e));
  return { left: `${f0 * 100}%`, width: `${Math.max(0, f1 - f0) * 100}%` };
};

export interface EventTimeStripProps {
  startMin: number;
  durationMin: number;
  language: AppLanguage;
  conflict: boolean;
  busy: Span[];
  locked: Span[];
  anchors?: AnchorLike[];
  minDuration?: DurationMinFloor;
  hideDuration?: boolean;
  onStartChange: (nextStartMin: number) => void;
  onDurationChange: (nextDurationMin: number) => void;
  onScrubbing?: (scrubbing: boolean) => void;
}

/** Shared time readout, full-day sleep-compressed 5-min start scrubber, and duration chips with 28px mobile edge guard. */
export const EventTimeStrip: React.FC<EventTimeStripProps> = ({
  startMin,
  durationMin,
  language,
  conflict,
  busy,
  locked,
  anchors,
  minDuration = 0,
  hideDuration = false,
  onStartChange,
  onDurationChange,
  onScrubbing,
}) => {
  const scale = useMemo(() => buildSleepScale(sleepSegments(anchors)), [anchors]);
  const pct = scale.minToFrac(startMin) * 100;
  const startLabel = formatMinutes12h(startMin, language);
  const endLabel = formatMinutes12h((startMin + durationMin) % DAY_MIN, language);
  const durationLabel = durationMin <= 0 ? 'بدون مدة' : formatDurationAr(durationMin);

  return (
    <div className={`space-y-3 rounded-xl border py-3 ${eventSheetBorder} ${eventSheetSurface}`}>
      <div className="flex items-center justify-between gap-2 px-3">
        <div className="flex items-center gap-2 dr-phone-meta text-xs font-medium text-[var(--text-muted)]">
          <Clock strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
          <span>الوقت</span>
        </div>
        <div className="flex min-w-0 items-center gap-2 font-mono-tabular dr-phone-meta text-xs">
          <span dir={language === 'ar' ? 'rtl' : 'ltr'} className="font-semibold text-[var(--dr-aqua)]">
            <TimeText value={startLabel} />
            {durationMin > 0 && <>{language === 'ar' ? ' ← ' : ' → '}<TimeText value={endLabel} /></>}
          </span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="shrink-0 text-[var(--text-muted)]">{durationLabel}</span>
        </div>
      </div>

      <div className={eventSheetTokens.rail}>
        <ScrubTrack
          value={startMin}
          min={0}
          max={MAX_START}
          step={STEP}
          toValue={scale.fracToMin}
          fromValue={scale.minToFrac}
          onChange={(next) => { onStartChange(next); haptic('tick'); }}
          onScrubbing={onScrubbing}
          aria-label="وقت البداية"
          aria-valuetext={startLabel}
          className={`dr-press relative h-11 w-full rounded-xl sun:bg-[var(--dr-modal-surface)] ${
            conflict ? 'border-amber-400/60' : 'border-[var(--border-locked)]'
          }`}
        >
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
            {locked.map((sp, i) => (
              <span
                key={`lk-${i}`}
                className="absolute inset-y-0 bg-rose-400/25"
                style={spanStyle(sp, scale.minToFrac)}
              />
            ))}
            {busy.map((sp, i) => (
              <span
                key={`bz-${i}`}
                className="absolute inset-y-0 bg-amber-400/20"
                style={spanStyle(sp, scale.minToFrac)}
              />
            ))}
            {scale.seams.map((m) => (
              <span
                key={`seam-${m}`}
                className="absolute inset-y-2 w-px bg-[var(--border-subtle)]"
                style={{ left: `${scale.minToFrac(m) * 100}%` }}
              />
            ))}
            <span
              style={{ left: `clamp(8px, ${pct}%, calc(100% - 8px))` }}
              className="absolute top-1 bottom-1 w-1 -translate-x-1/2 rounded-full bg-[var(--dr-aqua)]"
            />
          </span>
          {scale.wakeMin !== null && (
            <span
              className="pointer-events-none absolute bottom-0.5 whitespace-nowrap rounded-md bg-well px-1 text-xs leading-5 text-[var(--dr-ink-soft)]"
              style={{ left: `clamp(6px, ${scale.minToFrac(scale.wakeMin) * 100}%, calc(100% - 54px))`, transform: 'translateX(6px)' }}
            >
              <TimeText value={edgeClock(scale.wakeMin, language)} />
            </span>
          )}
          {scale.bedMin !== null && (
            <span
              className="pointer-events-none absolute bottom-0.5 whitespace-nowrap rounded-md bg-well px-1 text-xs leading-5 text-[var(--dr-ink-soft)]"
              style={{ left: `clamp(58px, ${scale.minToFrac(scale.bedMin) * 100}%, calc(100% - 6px))`, transform: 'translateX(calc(-100% - 6px))' }}
            >
              <TimeText value={edgeClock(scale.bedMin, language)} />
            </span>
          )}
          <span className="pointer-events-none absolute inset-x-0 top-1 text-center font-mono-tabular dr-phone-meta text-xs font-semibold text-[var(--dr-aqua)]">
            <TimeText value={startLabel} />
          </span>
        </ScrubTrack>
      </div>

      {!hideDuration && (
        <div className={eventSheetTokens.rail}>
          <DurationChips value={durationMin} onChange={onDurationChange} min={minDuration} />
        </div>
      )}
    </div>
  );
};
