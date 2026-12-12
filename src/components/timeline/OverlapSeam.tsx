import React from 'react';
import { Link2 } from 'lucide-react';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { canOverlap } from '../../engines/rhythm/habitOverlap';
import type { DayYMapper } from './dayYMapper';
import { seamStyle, type ColumnSlot } from './timelineColumns';

interface SeamSlice {
  key: string;
  startMin: number;
  endMin: number;
  data: DayTimelinePlacedItem;
}

/**
 * A 2px seam along only the minutes two merged habits share, with one link badge. The cards stay as they are:
 * the overlay takes no pointer events, so tap, hold and resize reach both halves.
 */
export const OverlapSeams: React.FC<{
  slices: SeamSlice[];
  slots: Map<string, ColumnSlot>;
  yMap: DayYMapper;
  draggingId?: string;
}> = ({ slices, slots, yMap, draggingId }) => (
  <>
    {slices.flatMap((a, i) =>
      slices.slice(i + 1).map((b) => {
        const x = a.data.habit;
        const y = b.data.habit;
        if (!x || !y || x.id === y.id || !canOverlap(x, y)) return null;
        if (a.data.id === draggingId || b.data.id === draggingId) return null;
        const from = Math.max(a.startMin, b.startMin);
        const to = Math.min(a.endMin, b.endMin);
        const column = seamStyle(slots.get(a.key), slots.get(b.key));
        if (to <= from || !column) return null;
        const topPx = yMap.minToY(from);
        return (
          <div
            key={`seam-${a.key}-${b.key}`}
            aria-hidden="true"
            style={{ ...column, top: `${topPx}px`, height: `${Math.max(2, yMap.minToY(to) - topPx)}px` }}
            className="pointer-events-none absolute z-[34] bg-[var(--dr-aqua)]"
          >
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full border border-[var(--dr-aqua)] bg-black [html.theme-sun_&]:bg-white text-[var(--dr-aqua)]">
              <Link2 size={16} strokeWidth={1.5} aria-hidden="true" />
            </span>
          </div>
        );
      })
    )}
  </>
);
