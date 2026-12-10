import type { ColumnSlot, TimeSpanSlice } from './timelineColumns';

type Slice = Pick<TimeSpanSlice, 'key' | 'startMin' | 'endMin'>;

/** Find neighbours before applying a height floor, which could otherwise force them into separate lanes. */
export function touchingSliceKeys(slices: readonly Slice[]): Set<string> {
  const active = slices.filter((s) => s.startMin < s.endMin);
  const starts = new Set(active.map((s) => s.startMin));
  const ends = new Set(active.map((s) => s.endMin));
  return new Set(active.filter((s) => ends.has(s.startMin) || starts.has(s.endMin)).map((s) => s.key));
}

/** Mark exact back-to-back edges on slots that share the same horizontal lane. */
export function markAbutting(slices: readonly Slice[], slots: Map<string, ColumnSlot>): void {
  const laneEdge = (slot: ColumnSlot, min: number) => `${slot.col}/${slot.cols}/${min}`;
  const starts = new Set<string>();
  const ends = new Set<string>();
  for (const slice of slices) {
    const slot = slots.get(slice.key);
    if (!slot || slice.startMin >= slice.endMin) continue;
    starts.add(laneEdge(slot, slice.startMin));
    ends.add(laneEdge(slot, slice.endMin));
  }
  for (const slice of slices) {
    const slot = slots.get(slice.key);
    if (!slot || slice.startMin >= slice.endMin) continue;
    const abutStart = ends.has(laneEdge(slot, slice.startMin));
    const abutEnd = starts.has(laneEdge(slot, slice.endMin));
    if (abutStart) slot.abutStart = true;
    if (abutEnd) slot.abutEnd = true;
  }
}
