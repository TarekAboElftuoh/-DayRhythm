import { isDoseInDueWindow } from './doseDueWindow';
import type { ScheduleBlock } from '../../types/dayrhythm';

export type UpNextKind = 'prayer' | 'suhoor' | 'wake' | 'dose' | 'sun' | 'event' | 'task' | 'habit' | 'cup';

/** One "القادم" candidate. `block.startMin` of 1440 or more means tomorrow. */
export interface UpNextItem {
  kind: UpNextKind;
  block: ScheduleBlock;
}

/** Same-minute order: prayer, Suhoor/wake, dose, sun, event, task, habit, cup. */
const KIND_RANK: Record<UpNextKind, number> = {
  prayer: 0, suhoor: 1, wake: 1, dose: 2, sun: 3, event: 4, task: 5, habit: 6, cup: 7,
};

/** Suhoor, sun and wake-up get the second line from this many minutes before they start. */
export const SOON_MIN = 90;

export function blockKind(b: ScheduleBlock): UpNextKind {
  if (b.id.startsWith('habit_')) return 'habit';
  if (b.id.startsWith('sunlight_')) return 'sun';
  return b.source === 'prayer' || b.emojiPair?.includes('🕌') ? 'prayer' : 'event';
}

export const compareUpNext = (a: UpNextItem, b: UpNextItem): number =>
  a.block.startMin - b.block.startMin || KIND_RANK[a.kind] - KIND_RANK[b.kind];

/** A point item (no duration) is over once its minute arrives. */
const isOver = (b: ScheduleBlock, nowMin: number): boolean => b.startMin + Math.max(0, b.durationMin) <= nowMin;

/**
 * Earliest item is `main`. `second` is the next thing while main is running (so prayers and doses
 * are never hidden), otherwise a Suhoor / sun / wake-up that is at most `SOON_MIN` away.
 * `ordered` is every item still ahead, main and second first.
 */
export function rankUpNext(
  items: UpNextItem[],
  nowMin: number
): { main: UpNextItem | null; second: UpNextItem | null; ordered: UpNextItem[] } {
  const live = items.filter((i) => i.kind === 'dose'
    ? isDoseInDueWindow(i.block.startMin, nowMin)
    : !isOver(i.block, nowMin)).sort(compareUpNext);
  const [main = null, ...rest] = live;
  if (!main) return { main, second: null, ordered: live };
  const running = main.block.startMin <= nowMin;
  const second =
    rest.find((i) =>
      running
        ? i.block.startMin > nowMin || i.kind === 'prayer' || i.kind === 'dose'
        : (i.kind === 'suhoor' || i.kind === 'wake' || i.kind === 'sun') && i.block.startMin - nowMin <= SOON_MIN
    ) ?? null;
  return { main, second, ordered: second ? [main, second, ...rest.filter((i) => i !== second)] : live };
}
