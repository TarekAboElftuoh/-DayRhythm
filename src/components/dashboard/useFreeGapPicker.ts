import { useCallback, useState } from 'react';
import type { FreeWindow } from '../../types/dayrhythm';
import type { DayTask } from '../../types/rhythm/dayTask';
import { formatMinutes24h } from '../../engines/prayerEngine';
import { schedulePatch } from './dayTaskModel';

const MIN_SLOT_MIN = 5;

/** The part of a tapped free gap that can still be filled. */
export interface GapSlot {
  startMin: number;
  lengthMin: number;
}

/**
 * `nowMin` is null on a future day. A gap that already started begins at the next 5-minute mark;
 * null when less than 5 minutes of it are left. Length comes from `endMin`: an expanded-gap tap moves `startMin`.
 */
export function resolveGapSlot(gap: Pick<FreeWindow, 'startMin' | 'endMin'>, nowMin: number | null): GapSlot | null {
  const startMin = nowMin !== null && gap.startMin < nowMin ? Math.ceil(nowMin / 5) * 5 : gap.startMin;
  const lengthMin = gap.endMin - startMin;
  return lengthMin >= MIN_SLOT_MIN ? { startMin, lengthMin } : null;
}

export const isTrimmedToFit = (task: Pick<DayTask, 'durationMin'>, lengthMin: number): boolean =>
  (task.durationMin ?? 0) > lengthMin;

/** Puts an inbox task at the slot; only a task longer than the slot gets a new duration. */
export function inboxInsertPatch(task: Pick<DayTask, 'durationMin'>, dateIso: string, slot: GapSlot): Partial<DayTask> {
  const patch = schedulePatch(dateIso, formatMinutes24h(slot.startMin));
  return isTrimmedToFit(task, slot.lengthMin) ? { ...patch, durationMin: slot.lengthMin } : patch;
}

export function useFreeGapPicker(nowMin: number | null) {
  const [slot, setSlot] = useState<GapSlot | null>(null);
  const openGap = useCallback((gap: FreeWindow) => setSlot(resolveGapSlot(gap, nowMin)), [nowMin]);
  const closeGap = useCallback(() => setSlot(null), []);
  return { slot, openGap, closeGap };
}
