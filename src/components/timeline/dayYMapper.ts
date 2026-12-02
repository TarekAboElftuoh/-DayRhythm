import type { DayTimelineLockedBlock } from '../../engines/lifeRhythmEngine';
import { clampToDaySlices, type PositionedSlice } from './types';
import { PX_PER_MIN } from './useTimelineDrag';

const MINUTES_PER_DAY = 1440;
export const SLEEP_CAP_PX = 100;

/**
 * A minute range drawn at its own px/min instead of the wake scale: a compressed idle gap,
 * the expanded gap, or a short standalone block held to a readable pill height.
 */
export interface PxSpan {
  start: number;
  end: number;
  pxPerMin: number;
}

interface Segment {
  start: number;
  end: number;
  isSleep: boolean;
  pxPerMin: number;
  yStart: number;
}

export interface DayYMapper {
  minToY: (min: number) => number;
  /** Exact inverse of minToY over the same segments (pointer Y → minute). */
  yToMin: (y: number) => number;
  gridHeightPx: number;
  isHourInSleep: (hour: number) => boolean;
  mapSlices: <T>(
    items: Array<{ startMin: number; endMin: number; key: string; data: T }>
  ) => PositionedSlice<T>[];
}

/**
 * Piecewise-linear minute → Y mapper. Sleep is compressed to `sleepCapPx`, each PxSpan gets its own
 * scale, and everything else runs at `wakePxPerMin`. Spans that overlap an earlier one are ignored.
 */
export function createDayYMapper(
  lockedBlocks: DayTimelineLockedBlock[],
  wakePxPerMin = PX_PER_MIN,
  sleepCapPx = SLEEP_CAP_PX,
  spans: PxSpan[] = []
): DayYMapper {
  const sleepIntervals: Array<{ start: number; end: number }> = [];
  for (const b of lockedBlocks) {
    if (b.kind !== 'sleep') continue;
    const s = ((b.startMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const dur = Math.max(1, Math.min(MINUTES_PER_DAY, b.endMin - b.startMin));
    const e = s + dur;
    if (e <= MINUTES_PER_DAY) {
      sleepIntervals.push({ start: s, end: e });
    } else {
      sleepIntervals.push({ start: 0, end: e - MINUTES_PER_DAY });
      sleepIntervals.push({ start: s, end: MINUTES_PER_DAY });
    }
  }
  sleepIntervals.sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const iv of sleepIntervals) {
    const prev = merged[merged.length - 1];
    if (prev && iv.start <= prev.end) prev.end = Math.max(prev.end, iv.end);
    else merged.push({ ...iv });
  }

  const totalSleepMin = merged.reduce((acc, iv) => acc + (iv.end - iv.start), 0);
  const sleepPxPerMin =
    totalSleepMin > 0 && totalSleepMin * wakePxPerMin > sleepCapPx
      ? sleepCapPx / totalSleepMin
      : wakePxPerMin;

  const pieces = [
    ...merged.map((iv) => ({ start: iv.start, end: iv.end, isSleep: true, pxPerMin: sleepPxPerMin })),
    ...spans
      .filter((sp) => sp.end > sp.start && sp.pxPerMin > 0)
      .map((sp) => ({ start: sp.start, end: sp.end, isSleep: false, pxPerMin: sp.pxPerMin })),
  ].sort((a, b) => a.start - b.start || (a.isSleep === b.isSleep ? 0 : a.isSleep ? -1 : 1));

  const segments: Segment[] = [];
  let cursor = 0;
  let yCursor = 0;
  for (const p of pieces) {
    const start = Math.max(p.start, cursor);
    if (start >= p.end) continue;
    if (start > cursor) {
      segments.push({ start: cursor, end: start, isSleep: false, pxPerMin: wakePxPerMin, yStart: yCursor });
      yCursor += (start - cursor) * wakePxPerMin;
    }
    segments.push({ start, end: p.end, isSleep: p.isSleep, pxPerMin: p.pxPerMin, yStart: yCursor });
    yCursor += (p.end - start) * p.pxPerMin;
    cursor = p.end;
  }
  if (cursor < MINUTES_PER_DAY) {
    segments.push({ start: cursor, end: MINUTES_PER_DAY, isSleep: false, pxPerMin: wakePxPerMin, yStart: yCursor });
    yCursor += (MINUTES_PER_DAY - cursor) * wakePxPerMin;
  }

  const minToY = (rawMin: number): number => {
    const m = Math.max(0, Math.min(MINUTES_PER_DAY, rawMin));
    for (const seg of segments) {
      if (m <= seg.end) return seg.yStart + (m - seg.start) * seg.pxPerMin;
    }
    return yCursor;
  };

  const yToMin = (y: number): number => {
    if (y <= 0) return 0;
    for (const seg of segments) {
      const segEndY = seg.yStart + (seg.end - seg.start) * seg.pxPerMin;
      if (y <= segEndY) return seg.start + (y - seg.yStart) / seg.pxPerMin;
    }
    return MINUTES_PER_DAY;
  };

  const isHourInSleep = (hour: number): boolean => {
    const mid = hour * 60 + 30;
    return merged.some((iv) => mid > iv.start && mid < iv.end);
  };

  // Exact geometry: top/height come only from the time scale (startMin/endMin). No minimum-height
  // floor, so a short block never bleeds past its endMin into the next block or free slot.
  const mapSlices = <T,>(
    items: Array<{ startMin: number; endMin: number; key: string; data: T }>
  ): PositionedSlice<T>[] =>
    items.flatMap((it) =>
      clampToDaySlices<T>(it.startMin, it.endMin, it.key, it.data, 0, wakePxPerMin).map((sl) => {
        const topPx = minToY(sl.startMin);
        const heightPx = Math.max(0, minToY(sl.endMin) - topPx);
        return { ...sl, topPx, heightPx };
      })
    );

  return { minToY, yToMin, gridHeightPx: yCursor, isHourInSleep, mapSlices };
}
