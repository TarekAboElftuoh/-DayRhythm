import React from 'react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/lifeRhythmEngine';
import { isReminderItem } from '../../engines/rhythm/reminderPins';
import type { DayYMapper } from './dayYMapper';
import { clampRangeToLockedMinutes, type LockedInterval } from './timelineCollision';
import type { ActiveTimelineDrag } from './useTimelineDrag';
import { formatHourRulerLabel } from './types';
import { TimeRange, TimeText } from '../ui/TimeText';

/** Ruler labels need at least this much height to avoid stacking. */
const LABEL_MIN_PX = 20;
const NOW_CLEARANCE_PX = 24;
/** Hour borders thinner than this would stack into a striped band, so they are skipped. */
const HOUR_LINE_MIN_PX = 6;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export interface FocusTick {
  min: number;
  major: boolean;
  labeled: boolean;
}

export function buildFocusTicks(focusRange: FreeWindow | null): FocusTick[] {
  if (!focusRange) return [];
  const dur = focusRange.durationMin;
  const step = dur >= 240 ? 30 : dur >= 90 ? 15 : 5;
  const ticks: FocusTick[] = [];
  for (let m = Math.ceil(focusRange.startMin / step) * step; m < focusRange.endMin; m += step) {
    const major = m % 60 === 0;
    ticks.push({ min: m, major, labeled: dur >= 90 ? major : m % 15 === 0 });
  }
  return ticks;
}

export const TimeGridRuler = React.memo(function TimeGridRuler({
  yMap,
  gridHeightPx,
  language,
  focusRange,
  ticksVisible,
  activeTicks,
  nowTopPx,
  clampedNow,
}: {
  yMap: DayYMapper;
  gridHeightPx: number;
  language: AppLanguage;
  focusRange: FreeWindow | null;
  ticksVisible: boolean;
  activeTicks: FocusTick[];
  nowTopPx: number;
  clampedNow: number;
}) {
  // Space hour and focus labels together, including both boundaries of the expanded gap.
  const labels = HOURS.flatMap((hour) => {
    const min = hour * 60;
    const top = yMap.minToY(min);
    if (ticksVisible && focusRange && min >= focusRange.startMin && min < focusRange.endMin) return [];
    if (yMap.minToY(min + 60) - top < LABEL_MIN_PX) return [];
    return [{ min, top, focused: false, text: formatHourRulerLabel(hour, language) }];
  });
  for (const { min, labeled } of activeTicks) {
    if (labeled) labels.push({ min, top: yMap.minToY(min), focused: true, text: formatMinutes12h(min, language) });
  }
  labels.sort((a, b) => a.top - b.top);
  let lastTop = -Infinity;
  const visible = labels.filter(({ top }) => {
    if (clampedNow >= 0 && Math.abs(top - nowTopPx) < NOW_CLEARANCE_PX) return false;
    if (top - lastTop < LABEL_MIN_PX) return false;
    lastTop = top;
    return true;
  });

  return (
    <div className="relative w-12 shrink-0 select-none sm:w-16" style={{ height: `${gridHeightPx}px` }}>
      {visible.map(({ min, top, focused, text }) => (
        <div key={min} style={{ top }} className="absolute inset-x-0 flex -translate-y-1/2 justify-end pe-1">
          <span className={`whitespace-nowrap font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] leading-4 ${
            focused ? 'text-[var(--accent-primary)]' : 'font-medium text-[var(--text-muted)]'
          }`}>
            <TimeText value={text} />
          </span>
        </div>
      ))}
      {clampedNow >= 0 && (
        <div
          style={{ top: `${nowTopPx}px` }}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-[38] flex -translate-y-1/2 items-center justify-center sm:px-0.5"
        >
          <span className="whitespace-nowrap rounded-full bg-[var(--dr-aqua)] px-1.5 py-px font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] font-bold leading-4 text-on-accent">
            <TimeText value={formatMinutes12h(clampedNow, language)} />
          </span>
        </div>
      )}
    </div>
  );
});

export const isMinuteInsideFoldedRange = (
  min: number,
  foldedRanges?: ReadonlyArray<{ startMin: number; endMin: number }>
): boolean => Boolean(foldedRanges?.some((r) => min > r.startMin && min < r.endMin));

export const TimeGridHourLines = React.memo(function TimeGridHourLines({
  yMap,
  activeTicks,
  foldedRanges,
}: {
  yMap: DayYMapper;
  activeTicks: FocusTick[];
  foldedRanges?: ReadonlyArray<{ startMin: number; endMin: number }>;
}) {
  return (
    <>
      {HOURS.map((hour) => {
        const hourMin = hour * 60;
        const top = yMap.minToY(hourMin);
        const h = yMap.minToY(hourMin + 60) - top;
        if (h < HOUR_LINE_MIN_PX) return null;
        const hideHourLine = isMinuteInsideFoldedRange(hourMin, foldedRanges);
        const showHalfHour = h >= 36 && !isMinuteInsideFoldedRange(hourMin + 30, foldedRanges);
        if (hideHourLine && !showHalfHour) return null;
        return (
          <div
            key={hour}
            style={{ top: `${top}px`, height: `${h}px` }}
            className={`pointer-events-none absolute inset-x-1 ${hideHourLine ? '' : 'border-t border-hairline'}`}
          >
            {showHalfHour && (
              <div style={{ top: `${yMap.minToY(hourMin + 30) - top}px` }} className="absolute inset-x-0 border-t border-dashed border-hairline" />
            )}
          </div>
        );
      })}
      {activeTicks.map((t) => (
        <div
          key={`gm-${t.min}`}
          style={{ top: `${yMap.minToY(t.min)}px` }}
          className={`pointer-events-none absolute inset-x-0 border-t ${
            t.major ? 'border-[var(--text-muted)]/35' : t.labeled ? 'border-[var(--text-muted)]/25' : 'border-[var(--border-locked)]'
          }`}
        />
      ))}
    </>
  );
});

export const TimeGridNowLine = React.memo(function TimeGridNowLine({
  nowTopPx,
}: {
  nowTopPx: number;
}) {
  return (
    <>
      {nowTopPx > 0 && (
        <div
          aria-hidden="true"
          style={{ top: 0, height: `${nowTopPx}px` }}
          className="pointer-events-none absolute inset-x-0 z-[35] bg-[var(--grid-past-veil)]"
        />
      )}
      <div
        style={{ top: `${nowTopPx}px` }}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 z-[38] flex -translate-y-1/2 items-center"
      >
        {/* Reaches under the time pill, so the two read as one mark. */}
        <div className="-ms-3 h-0.5 flex-1 rounded-full bg-gradient-to-l from-[var(--dr-aqua)] from-60% to-[var(--dr-aqua)]/25" />
      </div>
    </>
  );
});

export function TimeGridDragPreview({
  dragState,
  yMap,
  walls,
  language,
}: {
  dragState: ActiveTimelineDrag;
  yMap: DayYMapper;
  walls: LockedInterval[];
  language: AppLanguage;
}) {
  const point = isReminderItem(dragState.item);
  const end = dragState.startMin + dragState.durationMin;
  const clamped = clampRangeToLockedMinutes(dragState.startMin, end, walls);
  const topPx = yMap.minToY(clamped.startMin);
  const previewH = point ? 2 : Math.max(0, yMap.minToY(clamped.endMin) - topPx);
  const wall = dragState.blockedInterval;
  // The edge the card is stopped on: the wall below it starts there, the wall above it ends there.
  const wallMin = wall ? (wall.start >= end ? wall.start : wall.end) : null;
  return (
    <>
    {wallMin !== null && (
      <div aria-hidden="true" style={{ top: `${yMap.minToY(wallMin) - 1}px` }} className="pointer-events-none absolute inset-x-1 z-50 h-0.5 motion-safe:animate-pulse bg-[var(--dr-aqua)]" />
    )}
    <div
      style={{ top: `${topPx}px`, height: `${previewH}px`, maxHeight: `${previewH}px` }}
      className="pointer-events-none absolute inset-x-1 z-50 rounded-xl border-2 border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15"
    >
      <div
        className={`absolute end-2 ${
          topPx < 36 ? 'top-full mt-1.5' : '-top-8'
        } inline-flex items-center gap-1.5 rounded-full border border-[var(--dr-aqua)]/50 bg-[var(--dr-modal-surface)] px-2.5 py-1 font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] font-bold text-[var(--dr-aqua)] whitespace-nowrap`}
      >
        <span>
          {point
            ? <TimeText value={formatMinutes12h(dragState.startMin, language)} />
            : <TimeRange from={formatMinutes12h(dragState.startMin, language)} to={formatMinutes12h(end, language)} />}
        </span>
        {!point && <span className="text-[var(--text-muted)]">·</span>}
        {!point && <span className="font-digits text-ink">{formatDurationAr(dragState.durationMin)}</span>}
        {dragState.skippedLocked && (
          <span className="dr-phone-micro text-[11px] text-amber-300 sun:text-amber-800">تجاوز وقت ثابت</span>
        )}
      </div>
    </div>
    </>
  );
}
