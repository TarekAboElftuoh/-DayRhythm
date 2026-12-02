import React from 'react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/lifeRhythmEngine';
import type { DayYMapper } from './dayYMapper';
import { getClampedDragPreviewRect, type VisualLockedBound } from './timelineCollision';
import { PX_PER_MIN, type ActiveTimelineDrag } from './useTimelineDrag';
import { formatHourRulerLabel } from './types';

/** Ruler labels need at least this much height to avoid stacking. */
const LABEL_MIN_PX = 14;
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
}: {
  yMap: DayYMapper;
  gridHeightPx: number;
  language: AppLanguage;
  focusRange: FreeWindow | null;
  ticksVisible: boolean;
  activeTicks: FocusTick[];
}) {
  return (
    <div className="relative w-12 shrink-0 select-none" style={{ height: `${gridHeightPx}px` }}>
      {HOURS.map((hour) => {
        const top = yMap.minToY(hour * 60);
        const h = yMap.minToY((hour + 1) * 60) - top;
        // Inside the expanded range the labelled ticks below take over, so hour labels are not doubled.
        const inFocus =
          ticksVisible &&
          focusRange !== null &&
          hour * 60 >= focusRange.startMin &&
          hour * 60 < focusRange.endMin;
        const showLabel = h >= LABEL_MIN_PX && !inFocus;
        return (
          <div key={hour} style={{ top: `${top}px`, height: `${h}px` }} className="absolute inset-x-0 flex items-start justify-end ps-2">
            {showLabel && (
              <span className="-translate-y-2 font-mono-tabular text-xs font-medium text-zinc-500">
                {formatHourRulerLabel(hour, language)}
              </span>
            )}
          </div>
        );
      })}
      {activeTicks
        .filter((t) => t.labeled)
        .map((t) => (
          <div key={`gl-${t.min}`} style={{ top: `${yMap.minToY(t.min)}px` }} className="absolute inset-x-0 flex items-start justify-end ps-2">
            <span className="-translate-y-2 font-mono-tabular text-xs text-[#7FFFD4]/70">
              {formatMinutes12h(t.min, language)}
            </span>
          </div>
        ))}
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
          <div key={hour} style={{ top: `${top}px`, height: `${h}px` }} className="pointer-events-none absolute inset-x-0 border-t border-white/[0.06]">
            {h >= 36 && (
              <div style={{ top: `${yMap.minToY(hour * 60 + 30) - top}px` }} className="absolute inset-x-0 border-t border-dashed border-white/[0.025]" />
            )}
          </div>
        );
      })}
      {activeTicks.map((t) => (
        <div
          key={`gm-${t.min}`}
          style={{ top: `${yMap.minToY(t.min)}px` }}
          className={`pointer-events-none absolute inset-x-0 border-t ${
            t.major ? 'border-[#7FFFD4]/30' : t.labeled ? 'border-[#7FFFD4]/20' : 'border-white/[0.04]'
          }`}
        />
      ))}
    </>
  );
});

export const TimeGridNowLine = React.memo(function TimeGridNowLine({
  nowTopPx,
  clampedNow,
  language,
}: {
  nowTopPx: number;
  clampedNow: number;
  language: AppLanguage;
}) {
  return (
    <div
      style={{ top: `${nowTopPx}px` }}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 z-40 flex items-center"
    >
      <span className="h-2.5 w-2.5 -me-[5px] rounded-full bg-[var(--dr-aqua)]" />
      <div className="h-[1.5px] flex-1 bg-[#7FFFD4]/80" />
      <span className="me-1.5 rounded-full bg-[var(--dr-aqua)] px-1.5 py-0.5 font-mono-tabular text-xs font-bold text-black">
        {formatMinutes12h(clampedNow, language)}
      </span>
    </div>
  );
});

export function TimeGridDragPreview({
  dragState,
  yMap,
  zoom,
  lockedBounds,
  gridHeightPx,
  language,
}: {
  dragState: ActiveTimelineDrag;
  yMap: DayYMapper;
  zoom: number;
  lockedBounds: VisualLockedBound[];
  gridHeightPx: number;
  language: AppLanguage;
}) {
  const topPx = yMap.minToY(dragState.startMin);
  const rawH = yMap.minToY(dragState.startMin + dragState.durationMin) - topPx;
  const r = getClampedDragPreviewRect(dragState.startMin, dragState.durationMin, 0, PX_PER_MIN * zoom, lockedBounds, gridHeightPx);
  const previewH = Math.min(r.heightPx, rawH);
  return (
    <div
      style={{ top: `${topPx}px`, height: `${previewH}px`, maxHeight: `${previewH}px` }}
      className="pointer-events-none absolute inset-x-1 z-50 rounded-xl border-2 border-[var(--dr-aqua)] bg-[#7FFFD4]/15"
    >
      <div
        className={`absolute end-2 ${
          dragState.startMin < 45 ? 'top-full mt-1.5' : '-top-8'
        } inline-flex items-center gap-1.5 rounded-full border border-[#7FFFD4]/50 bg-[#040B09]/95 px-2.5 py-1 font-mono-tabular text-xs font-bold text-[var(--dr-aqua)] whitespace-nowrap`}
      >
        <span>
          {formatMinutes12h(dragState.startMin, language)} –{' '}
          {formatMinutes12h(dragState.startMin + dragState.durationMin, language)}
        </span>
        <span className="text-zinc-400">·</span>
        <span className="text-white">{formatDurationAr(dragState.durationMin)}</span>
        {dragState.skippedLocked && (
          <span className="text-xs text-amber-300">⚡ تخطي مقفل</span>
        )}
      </div>
    </div>
  );
}
