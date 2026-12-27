import type { ScheduleBlock } from '../../types/dayrhythm';
import { blockKind, rankUpNext } from './upNextRank';

/** Earliest timed block or habit still ahead; an all-day event only when nothing timed remains. */
export function pickNextBlock(
  remaining: ScheduleBlock[],
  habitBlocks: ScheduleBlock[],
  nowMin: number
): ScheduleBlock | null {
  const { main } = rankUpNext(
    [
      ...remaining.filter((b) => !b.isAllDay).map((block) => ({ kind: blockKind(block), block })),
      ...habitBlocks.map((block) => ({ kind: 'habit' as const, block })),
    ],
    nowMin
  );
  return main?.block ?? remaining.find((b) => b.isAllDay) ?? null;
}
