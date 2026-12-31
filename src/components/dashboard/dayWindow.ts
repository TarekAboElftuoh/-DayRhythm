/** Which of today's cards belong on screen at a minute of the day. Pure. */
import type { ScheduleBlock } from '../../types/dayrhythm';

/** Over by `nowMin`; a point item is over a minute after it starts. */
export const hasEnded = (startMin: number, durationMin: number, nowMin: number): boolean =>
  startMin + Math.max(1, durationMin) <= nowMin;

/** The day starts at wake-up. Someone still up after midnight also sees what is running or ahead before it. */
export const blocksInDayWindow = (blocks: ScheduleBlock[], nowMin: number, wakeMin: number): ScheduleBlock[] =>
  blocks.filter((b) => b.isAllDay || b.startMin >= wakeMin || (nowMin < wakeMin && !hasEnded(b.startMin, b.durationMin, nowMin)));
