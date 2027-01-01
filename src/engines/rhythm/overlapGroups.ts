/** Cards that share time with permission move as one in «إزاحة» and in "defer what follows" (owner's choice). */
import { canOverlap } from './habitOverlap';
import type { DayTimelinePlacedItem } from './timelineTypes';

/** The user allowed these two to share time: the same rule whichever of them moves. */
export function mayShareTime(a: DayTimelinePlacedItem, b: DayTimelinePlacedItem): boolean {
  if (a.habit && b.habit) return canOverlap(a.habit, b.habit);
  if (a.habit?.lockMerge || b.habit?.lockMerge) return false;
  if (a.kind === 'event' && b.kind === 'event') return Boolean(a.allowOverlap && b.allowOverlap);
  return Boolean(a.allowOverlap || b.allowOverlap);
}

type FootOf = (item: DayTimelinePlacedItem) => number;

export const sharesNow = (a: DayTimelinePlacedItem, b: DayTimelinePlacedItem, footOf: FootOf): boolean =>
  a.startMin < b.startMin + footOf(b) && b.startMin < a.startMin + footOf(a) && mayShareTime(a, b);

export interface OverlapGroup {
  items: DayTimelinePlacedItem[];
  startMin: number;
  /** Minutes from the first start to the last end. */
  foot: number;
}

const near = (min: number, step: number): number => Math.round(min / step) * step;

/** Minutes of a member after its group's start, on the grid. */
export const offsetIn = (group: OverlapGroup, item: DayTimelinePlacedItem, step: number): number => near(item.startMin - group.startMin, step);

/** Splits start-sorted items into chains that share time with permission. A lone item is a group of one. */
export function overlapGroups(sorted: readonly DayTimelinePlacedItem[], footOf: FootOf, step: number): OverlapGroup[] {
  const groups: OverlapGroup[] = [];
  for (const item of sorted) {
    const joined = groups.filter((g) => g.items.some((m) => sharesNow(m, item, footOf)));
    const home = joined[0];
    if (!home) { groups.push({ items: [item], startMin: item.startMin, foot: 0 }); continue; }
    for (const g of joined.slice(1)) {
      home.items.push(...g.items);
      groups.splice(groups.indexOf(g), 1);
    }
    home.items.push(item);
    home.items.sort((a, b) => a.startMin - b.startMin);
  }
  for (const g of groups) g.foot = Math.max(...g.items.map((i) => offsetIn(g, i, step) + footOf(i)));
  return groups;
}
