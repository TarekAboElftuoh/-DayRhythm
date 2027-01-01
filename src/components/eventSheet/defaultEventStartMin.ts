import { MAX_TIME_MIN, TIME_STEP, snapTime } from '../tasks/taskScrub';

const DEFAULT_WAKE_MIN = 6 * 60;
const DEFAULT_BED_MIN = 23 * 60;
const MIDDAY_MIN = 12 * 60;
const DAY_MIN = 1440;

const norm = (m: number) => ((Math.round(m) % DAY_MIN) + DAY_MIN) % DAY_MIN;

function isWithinActiveHours(nowMin: number, wakeMin: number, bedMin: number): boolean {
  const n = norm(nowMin);
  const w = norm(wakeMin);
  const b = norm(bedMin);
  if (w === b) return true;
  return w < b ? n >= w && n < b : n >= w || n < b;
}

/**
 * Smart default start minute for Add Event:
 * near the current time (rounded up to the next 5-min step) when inside active hours,
 * or midday (12:00) when outside active/awake hours.
 */
export function defaultEventStartMin(
  nowMin?: number,
  wakeMin: number = DEFAULT_WAKE_MIN,
  bedtimeMin: number = DEFAULT_BED_MIN,
): number {
  if (typeof nowMin !== 'number' || !Number.isFinite(nowMin)) return MIDDAY_MIN;
  const normalized = norm(nowMin);
  if (!isWithinActiveHours(normalized, wakeMin, bedtimeMin)) return MIDDAY_MIN;
  const nextFive = Math.ceil(normalized / TIME_STEP) * TIME_STEP;
  return nextFive > MAX_TIME_MIN ? MAX_TIME_MIN : snapTime(nextFive);
}
