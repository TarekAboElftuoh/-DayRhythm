import type { DailyRhythmPlan, HydrationDayLog, TravelState } from '../../../types/dayrhythm';

type Slot = DailyRhythmPlan['hydrationSlots'][number];
type Logged = HydrationDayLog['slots'];

export const LATE_AFTER_MIN = 10;

export interface CupRules {
  nowMinutes: number;
  lowEnergyActive: boolean;
  waterPaused: boolean;
}

/** Same travel rule as the water alarms. */
export const isWaterPaused = (travel: TravelState | undefined): boolean =>
  Boolean(travel?.active && travel.deferredCategories?.includes('water'));

/** Unlogged for 10 minutes or more. A cup with no reminder (silent, calm day, travel) is never late. */
export function isCupLate(scheduled: Slot[], logged: Logged, idx: number, rules: CupRules): boolean {
  const slot = scheduled[idx];
  if (!slot || logged[idx] || slot.silent || rules.waterPaused) return false;
  if (rules.lowEnergyActive && idx % 2 === 1) return false;
  return rules.nowMinutes - slot.timeMinutes >= LATE_AFTER_MIN;
}

export type NextCup =
  | { kind: 'next'; slot: Slot }
  /** Nothing still ahead today, but cups were never logged. */
  | { kind: 'remaining'; count: number }
  | { kind: 'done' };

/** A cup whose time has passed is never offered as the upcoming one. */
export function resolveNextCup(scheduled: Slot[], logged: Logged, nowMinutes: number): NextCup {
  const open = scheduled.filter((_, idx) => !logged[idx]);
  if (open.length === 0) return { kind: 'done' };
  const slot = open.find((s) => s.timeMinutes >= nowMinutes);
  return slot ? { kind: 'next', slot } : { kind: 'remaining', count: open.length };
}
