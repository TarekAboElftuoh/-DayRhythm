import { PrayerTimeItem } from '../../types/dayrhythm';
import { resolvePrayerWindows, type PrayerWindowProfile } from '../prayer/prayerWindows';
import { wrap1440 } from '../rhythm/constants';

/** Inclusive, may wrap past midnight. */
export interface MinuteWindow {
  startMin: number;
  endMin: number;
}

export interface PrayerBlockedWindow extends MinuteWindow {
  prayerId: PrayerTimeItem['id'];
}

export const PRE_ADHAN_BLOCK_MIN = 3;

/**
 * Builds today's inclusive prayer blocked windows `[adhan - 3m, prayer window end]`.
 */
export function buildPrayerBlockedWindows(
  prayers: PrayerTimeItem[],
  profile: PrayerWindowProfile,
  todayWeekday: number
): PrayerBlockedWindow[] {
  return resolvePrayerWindows(prayers, profile, todayWeekday).map((w) => ({
    prayerId: w.prayer.id,
    startMin: wrap1440(w.startMin - PRE_ADHAN_BLOCK_MIN),
    endMin: wrap1440(w.endMin),
  }));
}

/**
 * Returns true if `minute` (0..1439) falls inside any circular inclusive blocked window.
 */
export function isMinuteInBlockedWindows(
  minute: number,
  blockedWindows: readonly MinuteWindow[]
): boolean {
  const m = wrap1440(minute);
  return blockedWindows.some((w) => {
    if (w.startMin <= w.endMin) {
      return m >= w.startMin && m <= w.endMin;
    }
    return m >= w.startMin || m <= w.endMin;
  });
}

const CUP_STEP_MIN = 5;
/** No cup is ever scheduled after 11:55 PM. */
export const LAST_CUP_MIN = 23 * 60 + 55;

export function ceilToCupStep(minute: number): number {
  return Math.ceil(minute / CUP_STEP_MIN) * CUP_STEP_MIN;
}

/** Every unblocked 5-minute clock step in `[fromMin, toMin]` (minutes from today's 00:00). */
export function freeCupSteps(fromMin: number, toMin: number, blockedWindows: readonly MinuteWindow[]): number[] {
  const steps: number[] = [];
  const end = Math.min(toMin, LAST_CUP_MIN);
  for (let m = ceilToCupStep(Math.max(0, fromMin)); m <= end; m += CUP_STEP_MIN) {
    if (!isMinuteInBlockedWindows(m, blockedWindows)) steps.push(m);
  }
  return steps;
}

/** Spreads `count` cups evenly over `steps`; times repeat only when there are fewer steps than cups. */
export function spreadCups(steps: number[], count: number): number[] {
  if (count <= 0 || steps.length === 0) return [];
  return Array.from(
    { length: count },
    (_, i) => steps[count > 1 ? Math.round((i * (steps.length - 1)) / (count - 1)) : 0]
  );
}
