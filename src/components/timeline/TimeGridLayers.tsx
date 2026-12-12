import React from 'react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/lifeRhythmEngine';
import { isReminderItem } from '../../engines/rhythm/reminderPins';
import type { DayYMapper } from './dayYMapper';
import { clampRangeToLockedMinutes, type LockedInterval } from './timelineCollision';
import type { ActiveTimelineDrag } from './useTimelineDrag';
import { formatHourRulerLabel } from './types';

/** Ruler labels need at least this much height to avoid stacking. */
const LABEL_MIN_PX = 14;
const NOW_CLEARANCE_PX = 22;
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
  return (
    <div className="relative w-14 sm:w-16 shrink-0 select-none" style={{ height: `${gridHeightPx}px` }}>
      {HOURS.map((hour) => {
        const top = yMap.minToY(hour * 60);
        const h = yMap.minToY((hour + 1) * 60) - top;
        // Inside the expanded range the labelled ticks below take over, so hour labels are not doubled.
        const inFocus =
          ticksVisible &&
          focusRange !== null &&
          hour * 60 >= focusRange.startMin &&
          hour * 60 < focusRange.endMin;
        const nearNow = Math.abs(top - nowTopPx) < NOW_CLEARANCE_PX;
        const showLabel = h >= LABEL_MIN_PX && !inFocus && !nearNow;
        return (
          <div key={hour} style={{ top: `${top}px`, height: `${h}px` }} className="absolute inset-x-0 flex items-start justify-end sm:ps-1.5">
            {showLabel && (
              <span className="-translate-y-2 whitespace-nowrap font-mono-tabular font-digits text-xs font-medium text-[var(--text-muted)]">
                <bdi>{formatHourRulerLabel(hour, language)}</bdi>
              </span>
            )}
          </div>
        );
      })}
      {activeTicks
        .filter((t) => t.labeled)
        .map((t) => {
          const top = yMap.minToY(t.min);
          if (Math.abs(top - nowTopPx) < NOW_CLEARANCE_PX) return null;
          return (
            <div key={`gl-${t.min}`} style={{ top: `${top}px` }} className="absolute inset-x-0 flex items-start justify-end sm:ps-1.5">
              <span className="-translate-y-2 whitespace-nowrap font-mono-tabular font-digits text-[10px] sm:text-xs text-[var(--accent-primary)] opacity-75">
                <bdi>{formatMinutes12h(t.min, language)}</bdi>
              </span>
            </div>
          );
        })}
      {clampedNow >= 0 && (
        <div
          style={{ top: `${nowTopPx}px` }}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-40 flex -translate-y-1/2 items-center justify-center sm:px-0.5"
        >
          <span className="whitespace-nowrap rounded-full bg-[var(--dr-aqua)] px-0.5 sm:px-1.5 py-0.5 font-mono-tabular font-digits text-[10px] font-bold leading-none text-[var(--bg-canvas)]">
            <bdi>{formatMinutes12h(clampedNow, language)}</bdi>
          </span>
        </div>
      )}
    </div>
  );
});

export const TimeGridHourLines = React.memo(function TimeGridHourLines({
  yMap,
  activeTicks,
}: {
  yMap: DayYMapper;
  activeTicks: FocusTick[];
}) {
  return (
    <>
      {HOURS.map((hour) => {
        const top = yMap.minToY(hour * 60);
        const h = yMap.minToY((hour + 1) * 60) - top;
        if (h < HOUR_LINE_MIN_PX) return null;
        return (
          <div key={hour} style={{ top: `${top}px`, height: `${h}px` }} className="pointer-events-none absolute inset-x-0 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
            {h >= 36 && (
              <div style={{ top: `${yMap.minToY(hour * 60 + 30) - top}px` }} className="absolute inset-x-0 border-t border-dashed border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]" />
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
        className="pointer-events-none absolute inset-x-0 z-40 flex -translate-y-1/2 items-center"
      >
        <span className="h-2.5 w-2.5 -ms-[5px] shrink-0 rounded-full bg-[var(--dr-aqua)]" />
        <div className="h-[1.5px] flex-1 bg-[var(--dr-aqua)]/80" />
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
      <div aria-hidden="true" style={{ top: `${yMap.minToY(wallMin) - 1}px` }} className="pointer-events-none absolute inset-x-1 z-50 h-0.5 animate-pulse bg-[var(--dr-aqua)]" />
    )}
    <div
      style={{ top: `${topPx}px`, height: `${previewH}px`, maxHeight: `${previewH}px` }}
      className="pointer-events-none absolute inset-x-1 z-50 rounded-xl border-2 border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15"
    >
      <div
        className={`absolute end-2 ${
          topPx < 36 ? 'top-full mt-1.5' : '-top-8'
        } inline-flex items-center gap-1.5 rounded-full border border-[var(--dr-aqua)]/50 bg-black [html.theme-sun_&]:bg-[var(--bg-surface)] px-2.5 py-1 font-mono-tabular font-digits text-xs font-bold text-[var(--dr-aqua)] whitespace-nowrap`}
      >
        <span className="font-digits">
          <bdi>{formatMinutes12h(dragState.startMin, language)}</bdi>
          {!point && <> – <bdi>{formatMinutes12h(end, language)}</bdi></>}
        </span>
        {!point && <span className="text-[var(--text-muted)]">·</span>}
        {!point && <span className="font-digits text-[var(--text-primary)]">{formatDurationAr(dragState.durationMin)}</span>}
        {dragState.skippedLocked && (
          <span className="text-xs text-amber-300 [html.theme-sun_&]:text-amber-800">تخطي مقفل</span>
        )}
      </div>
    </div>
    </>
  );
}
