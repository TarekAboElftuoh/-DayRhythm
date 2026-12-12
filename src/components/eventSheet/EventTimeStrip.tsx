import React from 'react';
import { Clock } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/lifeRhythmEngine';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { DAY_MIN, TimeScrubber, type Span } from '../timeline/TimeScrubber';
import { DurationChips, type DurationMinFloor } from './DurationChips';
import { eventSheetBorder, eventSheetSurface, eventSheetTokens } from './eventSheetTokens';

export interface EventTimeStripProps {
  startMin: number;
  durationMin: number;
  language: AppLanguage;
  conflict: boolean;
  busy: Span[];
  locked: Span[];
  minDuration?: DurationMinFloor;
  hideDuration?: boolean;
  onStartChange: (nextStartMin: number) => void;
  onDurationChange: (nextDurationMin: number) => void;
  onScrubbing?: (scrubbing: boolean) => void;
}

/** Shared time readout, horizontal 5-min start scrubber, and duration chips with 28px mobile edge guard. */
export const EventTimeStrip: React.FC<EventTimeStripProps> = ({
  startMin,
  durationMin,
  language,
  conflict,
  busy,
  locked,
  minDuration = 0,
  hideDuration = false,
  onStartChange,
  onDurationChange,
  onScrubbing,
}) => {
  const startLabel = formatMinutes12h(startMin, language);
  const endLabel = formatMinutes12h((startMin + durationMin) % DAY_MIN, language);
  const durationLabel = durationMin <= 0 ? 'بدون مدة' : formatDurationAr(durationMin);
  const rulerBorder = conflict ? '' : '[&>[role=slider]:not(:focus-visible)]:border-white/10 [html.theme-sun_&>[role=slider]:not(:focus-visible)]:border-[var(--sun-hairline)]';

  return (
    <div className={`space-y-3 rounded-xl border py-3 ${eventSheetBorder} ${eventSheetSurface}`}>
      <div className="flex items-center justify-between gap-2 px-3">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
          <Clock strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
          <span>الوقت</span>
        </div>
        <div className="flex min-w-0 items-center gap-2 font-mono-tabular text-xs">
          <bdi dir="ltr" className="font-semibold text-[var(--dr-aqua)]">
            {durationMin > 0 ? `${startLabel} → ${endLabel}` : startLabel}
          </bdi>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="shrink-0 text-[var(--text-muted)]">{durationLabel}</span>
        </div>
      </div>

      <div className={`${eventSheetTokens.rail} ${rulerBorder} [html.theme-sun_&>[role=slider]]:bg-[#ffffff] [html.theme-sun_&]:[--dr-tick:rgb(15_23_42_/_0.2)]`}>
        <MotionMaxScope>
          <TimeScrubber
            startMin={startMin}
            language={language}
            conflict={conflict}
            busy={busy}
            locked={locked}
            onChange={onStartChange}
            onScrubbing={onScrubbing}
          />
        </MotionMaxScope>
      </div>

      {!hideDuration && (
        <div className={eventSheetTokens.rail}>
          <DurationChips value={durationMin} onChange={onDurationChange} min={minDuration} />
        </div>
      )}
    </div>
  );
};
