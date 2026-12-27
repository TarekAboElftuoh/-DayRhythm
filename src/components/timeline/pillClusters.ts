import { isBlockingAnchor, type DayTimelineLockedBlock } from '../../engines/rhythm/timelineTypes';
import type { PxSpan } from './dayYMapper';
import { normalizeLockedIntervals, type LockedInterval } from './timelineCollision';

export function pillClusters(
  active: LockedInterval[],
  hardLocked: DayTimelineLockedBlock[],
  fixedSpans: LockedInterval[],
  pxPerMin: number,
  floorPx: number,
  maxMin = 15
): PxSpan[] {
  const blockers = [
    ...normalizeLockedIntervals(hardLocked.filter((b) =>
      isBlockingAnchor(b) || b.id.startsWith('sunlight_') || b.id.startsWith('sunrise_')
    )),
    ...fixedSpans,
  ];
  const shortRanges = active.filter(({ start, end }) =>
    end - start < maxMin && (end - start) * pxPerMin < floorPx &&
    !blockers.some((b) => b.start < end && start < b.end)
  ).sort((a, b) => a.start - b.start);

  const spans: PxSpan[] = [];
  for (const { start, end } of shortRanges) {
    const scale = floorPx / (end - start);
    const last = spans.at(-1);
    if (last && start < last.end) {
      last.end = Math.max(last.end, end);
      last.pxPerMin = Math.max(last.pxPerMin, scale);
    } else {
      spans.push({ start, end, pxPerMin: scale });
    }
  }
  return spans;
}
