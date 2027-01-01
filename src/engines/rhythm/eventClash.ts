/** A task or a fixed habit sitting on an event: both stay where the user put them, and the card shows the clash mark. */
import { isSystemBlockId, type DayTimelinePlacedItem } from './timelineTypes';

/** Sun, water and creative cards move by themselves, so they never clash. */
const isRealEvent = (p: DayTimelinePlacedItem): boolean =>
  p.kind === 'event' && !p.completed && p.scheduleBlock?.source !== 'creative' && !isSystemBlockId(p.sourceId);

export function clashesWithEvent(
  placed: readonly DayTimelinePlacedItem[], startMin: number, endMin: number, neverShares = false,
): boolean {
  return placed.some((p) => isRealEvent(p) && (neverShares || !p.allowOverlap) && p.startMin < endMin && startMin < p.endMin);
}
