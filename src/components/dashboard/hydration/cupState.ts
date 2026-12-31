import type { DailyRhythmPlan, HydrationDayLog, TravelState } from '../../../types/dayrhythm';
import { tr } from '../../../engines/i18nLive';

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

/** A cup whose time has passed is never offered as the upcoming one, nor one a calm day keeps silent. */
export function resolveNextCup(scheduled: Slot[], logged: Logged, nowMinutes: number, calmDay = false): NextCup {
  const open = scheduled.filter((_, idx) => !logged[idx]);
  if (open.length === 0) return { kind: 'done' };
  const slot = scheduled.find((s, idx) => !logged[idx] && s.timeMinutes >= nowMinutes && !(calmDay && idx % 2 === 1));
  return slot ? { kind: 'next', slot } : { kind: 'remaining', count: open.length };
}

export type CupVisualState =
  | 'logged'
  | 'logged-extra'
  | 'late'
  | 'paused'
  | 'elapsed'
  | 'next'
  | 'upcoming'
  | 'unscheduled';

export interface CupVisualInput {
  scheduled: Slot[];
  logged: Logged;
  idx: number;
  rules: CupRules;
  nextIndex?: number;
  /** True when rendering a past/historical day (no upcoming or late states). */
  isHistorical?: boolean;
  /** Optional target count override for historical days without per-cup schedules. */
  historicalTarget?: number;
}

/** Resolves the single visual state of a cup tile across live, paused, lowered-target, and historical days. */
export function resolveCupVisualState({
  scheduled,
  logged,
  idx,
  rules,
  nextIndex,
  isHistorical = false,
  historicalTarget,
}: CupVisualInput): CupVisualState {
  const filled = Boolean(logged[idx]);
  const slot = scheduled[idx];

  if (isHistorical) {
    if (filled) {
      const target = historicalTarget ?? scheduled.length;
      return target > 0 && idx >= target ? 'logged-extra' : 'logged';
    }
    return 'elapsed';
  }

  if (filled) return slot ? 'logged' : 'logged-extra';
  if (!slot) return 'unscheduled';
  if (isCupLate(scheduled, logged, idx, rules)) return 'late';
  if (rules.waterPaused) return 'paused';
  if (idx === nextIndex) return 'next';
  if (slot.timeMinutes < rules.nowMinutes) return 'elapsed';
  return 'upcoming';
}

const STATE_LABEL_AR: Record<CupVisualState, string> = {
  logged: 'مُسجّل',
  'logged-extra': 'إضافي مُسجّل',
  late: 'متأخر',
  paused: 'مؤجل',
  elapsed: 'فات وقته',
  next: 'التالي',
  upcoming: 'قادم',
  unscheduled: 'إضافي',
};

const STATE_LABEL_EN: Record<CupVisualState, string> = {
  logged: 'Logged',
  'logged-extra': 'Extra, logged',
  late: 'Late',
  paused: 'Paused',
  elapsed: 'Missed',
  next: 'Next',
  upcoming: 'Upcoming',
  unscheduled: 'Extra',
};

/** State name in the current language. */
export const cupStateLabelAr = (state: CupVisualState): string => tr(STATE_LABEL_AR[state], STATE_LABEL_EN[state]);
