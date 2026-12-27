import type { DayTimelinePlacedItem } from '../../engines/rhythm/timelineTypes';
import type { UntimedDayTask } from '../../engines/rhythm/dayTaskTimeline';
import type { FreeWindow } from '../../types/rhythm/habits';
import type { DayCapacity } from './taskTypes';

export interface DayCapacityInput {
  freeWindows: readonly Pick<FreeWindow, 'startMin' | 'endMin' | 'durationMin'>[];
  placedBlocks: readonly Pick<DayTimelinePlacedItem, 'kind' | 'startMin' | 'endMin' | 'durationMin' | 'completed'>[];
  untimedTodayTasks: readonly (Pick<UntimedDayTask, 'durationMin'> & { completed?: boolean })[];
  nowMin: number;
  wakeMin: number;
  bedtimeMin: number;
  pointTaskMin?: number;
}

const wrapRel = (min: number, wakeMin: number): number => (((min - wakeMin) % 1440) + 1440) % 1440;

function spanRel(startMin: number, endMin: number, durationMin: number, wakeMin: number): [number, number] {
  const s = wrapRel(startMin, wakeMin);
  if (durationMin > 0) return [s, s + durationMin];
  const raw = endMin >= startMin ? endMin - startMin : endMin - startMin + 1440;
  return [s, s + raw];
}

const overlapLen = (a0: number, a1: number, b0: number, b1: number): number =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** Compute remaining free capacity vs planned open DayTasks for today. */
export function computeDayCapacity({
  freeWindows,
  placedBlocks,
  untimedTodayTasks,
  nowMin,
  wakeMin,
  bedtimeMin,
  pointTaskMin = 0,
}: DayCapacityInput): DayCapacity {
  const nowRel = wrapRel(nowMin, wakeMin);
  const bedRel = bedtimeMin === wakeMin ? 0 : wrapRel(bedtimeMin, wakeMin);
  const habits = placedBlocks.filter((b) => b.kind === 'habit').map((b) => spanRel(b.startMin, b.endMin, b.durationMin, wakeMin));

  let freeRaw = 0;
  if (nowRel < bedRel) {
    for (const w of freeWindows) {
      const [ws, we] = spanRel(w.startMin, w.endMin, w.durationMin, wakeMin);
      const cs = Math.max(ws, nowRel);
      const ce = Math.min(we, bedRel);
      if (ce <= cs) continue;
      let habitOverlap = 0;
      for (const [hs, he] of habits) habitOverlap += overlapLen(cs, ce, hs, he);
      freeRaw += Math.max(0, (ce - cs) - habitOverlap);
    }
  }

  let plannedRaw = 0;
  for (const b of placedBlocks) {
    if (b.kind !== 'task' || b.completed) continue;
    if (b.durationMin <= 0) {
      plannedRaw += pointTaskMin;
    } else {
      const [ts, te] = spanRel(b.startMin, b.endMin, b.durationMin, wakeMin);
      plannedRaw += Math.max(0, te - Math.max(ts, nowRel));
    }
  }
  for (const t of untimedTodayTasks) {
    if (t.completed) continue;
    plannedRaw += t.durationMin && t.durationMin > 0 ? t.durationMin : pointTaskMin;
  }

  const freeMin = Math.max(0, Math.round(freeRaw));
  const plannedMin = Math.max(0, Math.round(plannedRaw));
  const overMin = Math.max(0, plannedMin - freeMin);
  const pct = freeMin > 0 ? Math.round((plannedMin / freeMin) * 100) : (plannedMin > 0 ? 100 : 0);
  const level: DayCapacity['level'] =
    pct > 100 || (plannedMin > 0 && freeMin === 0) ? 'over' : pct >= 85 ? 'tight' : 'calm';

  return { freeMin, plannedMin, overMin, pct, level };
}
