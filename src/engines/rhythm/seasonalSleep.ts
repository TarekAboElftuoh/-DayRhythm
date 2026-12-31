import type { PrayerTimeItem, SeasonalSleepPlan } from '../../types/dayrhythm';
import { getSpecialFastDay } from '../prayerEngine';
import { isFastingProhibited } from '../prayer/calendarMeta';
import { clamp, DEFAULT_LIFE_PROFILE, wrap1440 } from './constants';
import { buildDayAnchors } from './sleepSolver/buildDayAnchors';
import { DEFAULT_SLEEP_RULES, type SleepDayPlan, type SleepRules } from './sleepSolver/solverTypes';
import { solveSleepDay } from './sleepSolver/solveSleepDay';

export const SEASONAL_SLEEP_CONSTANTS = {
  NORMAL_WAKE_BEFORE_FAJR_MIN: 15,
  FASTING_WAKE_FLOOR_MIN: 25,
  FASTING_WAKE_BEFORE_FAJR_MIN: 45,
  NORMAL_BED_AFTER_ISHA_MIN: 30,
  RAMADAN_BED_AFTER_ISHA_MIN: 90,
  SHORT_NIGHT_THRESHOLD_MIN: 330,
  MEDIUM_DEFICIT_LIGHT_NAP_THRESHOLD_MIN: 45,
  LIGHT_NAP_MIN: 25,
  FULL_CYCLE_NAP_MIN: 90,
  DEFAULT_TARGET_SLEEP_MIN: 450,
  POST_FAJR_DELAY_MIN: 20,
  POST_DHUHR_DELAY_MIN: 35,
  PRE_ASR_BUFFER_MIN: 15,
  PRE_MAGHRIB_LIGHT_BUFFER_MIN: 45,
} as const;

export interface SeasonalSleepSolverInput {
  fajrMin: number;
  sunriseMin: number;
  dhuhrMin: number;
  asrMin: number;
  maghribMin: number;
  ishaMin: number;
  isFasting: boolean;
  isRamadan: boolean;
  targetSleepMin?: number;
  /** User's Suhoor lead before Fajr; applies on fasting mornings only. */
  suhoorLeadMinutes?: number;
  sleepStrategy?: SleepRules['sleepStrategy'];
}

const finiteOr = (n: number | undefined, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? n : fallback;

/** Minutes before Fajr to wake on a fasting day, with a 25-minute Suhoor floor. */
export const fastingWakeLeadMin = (suhoorLeadMinutes?: number): number =>
  Math.max(
    SEASONAL_SLEEP_CONSTANTS.FASTING_WAKE_FLOOR_MIN,
    finiteOr(suhoorLeadMinutes, SEASONAL_SLEEP_CONSTANTS.FASTING_WAKE_BEFORE_FAJR_MIN)
  );

/** Solver rules for one night: the user's target, Suhoor lead (fasting only) and nap choices. */
export function sleepRulesFor(input: Partial<Pick<SleepRules,
  'workDayNapPolicy' | 'sunnahNapMin' | 'sleepStrategy' | 'sleepLatencyMin' | 'postIshaWindDownMin' |
  'postEventBufferMin' | 'napLatencyMin' | 'postFajrDelayMin' | 'coreFloorMin' | 'continuityMaxStepMin'
>> & {
  targetSleepMin?: number;
  suhoorLeadMinutes?: number;
  /** The user's wake lead before Fajr on a normal morning. */
  wakeLeadMinutes?: number;
}): SleepRules {
  const { targetSleepMin, suhoorLeadMinutes, wakeLeadMinutes, ...overrides } = input;
  return {
    ...DEFAULT_SLEEP_RULES,
    ...overrides,
    targetSleepMin: clamp(Math.round(finiteOr(targetSleepMin, DEFAULT_SLEEP_RULES.targetSleepMin)), 180, 720),
    normalWakeLeadMin: clamp(Math.round(finiteOr(wakeLeadMinutes, DEFAULT_SLEEP_RULES.normalWakeLeadMin)), 0, 180),
    fastingWakeLeadMin: fastingWakeLeadMin(suhoorLeadMinutes),
    workDayNapPolicy: input.workDayNapPolicy ?? DEFAULT_SLEEP_RULES.workDayNapPolicy,
    sunnahNapMin: input.sunnahNapMin ?? DEFAULT_SLEEP_RULES.sunnahNapMin,
  };
}

/** Solver output in the plan's stable shape. */
export function toSeasonalPlan(
  { night, nap, rest, coreFeasible, coreShortfallMin, conflictWarningAr }: SleepDayPlan,
  isFasting: boolean,
  isRamadan: boolean,
  targetSleepMin: number
): SeasonalSleepPlan {
  return {
    mode: night.mode,
    isFasting,
    isRamadan,
    targetSleepMin,
    wakeTimeMin: night.wakeMin,
    earliestBedtimeMin: night.earliestBedtimeMin,
    bedtimeMin: night.bedtimeMin,
    availableNightMin: night.availableNightMin,
    nightSleepMin: night.nightSleepMin,
    nightDurationMin: night.durationMin,
    deficitMin: night.deficitMin,
    postFajrStartMin: rest ? wrap1440(rest.startMin) : null,
    postFajrEndMin: rest ? wrap1440(rest.startMin + rest.durationMin) : null,
    postFajrDurationMin: rest?.durationMin ?? 0,
    postFajrSleepMin: rest?.sleepMin ?? 0,
    postFajrIsCore: rest?.isCore,
    postDhuhrNapStartMin: nap ? wrap1440(nap.startMin) : null,
    postDhuhrNapDurationMin: nap?.durationMin ?? 0,
    postDhuhrNapSleepMin: nap?.sleepMin ?? 0,
    totalSleepMin: night.sleepMin + (rest?.sleepMin ?? 0) + (nap?.sleepMin ?? 0),
    coreFeasible,
    coreShortfallMin,
    conflictWarningAr,
  };
}

/** One set of prayer times standing in for both sides of the night (default prayer durations). */
export function computeSeasonalSleepPlan(input: SeasonalSleepSolverInput): SeasonalSleepPlan {
  const times = [
    ['fajr', input.fajrMin], ['sunrise', input.sunriseMin], ['dhuhr', input.dhuhrMin],
    ['asr', input.asrMin], ['maghrib', input.maghribMin], ['isha', input.ishaMin],
  ] as const;
  const day = buildDayAnchors({
    prayers: times.map(([id, adhanMinutes]) => ({ id, adhanMinutes, isObligatory: id !== 'sunrise' }) as PrayerTimeItem),
    profile: DEFAULT_LIFE_PROFILE,
    isFasting: input.isFasting,
    isRamadan: input.isRamadan,
  });
  const rules = sleepRulesFor(input);
  return toSeasonalPlan(solveSleepDay(day, day, rules), input.isFasting, input.isRamadan, rules.targetSleepMin);
}

export interface FastingDayInput {
  weekday: number; // 0=Sun..6=Sat
  fastingDays: number[]; // Custom selected weekdays (e.g., Mon/Thu [1, 4], Sat [6])
  dateIso?: string;
  timeZone?: string;
  fastingOverride?: 'auto' | 'fasting' | 'normal';
  /** Optional precomputed special fast label (Ramadan, White Days, Arafah, Ashura). */
  specialFastAr?: string | null;
  isWhiteDay?: boolean;
  isRamadan?: boolean;
  whiteDaysEnabled?: boolean;
}

/**
 * Single authoritative fasting detector shared across hydration, medications, Suhoor, and conflict checks.
 * Honors custom selected weekdays (Mon/Thu default), Ramadan (Hijri month 9), Arafah/Ashura,
 * opt-in White Days, and one-off toggles.
 */
export function isFastingDay(input: FastingDayInput): boolean {
  if (input.fastingOverride === 'fasting') return true;
  if (input.fastingOverride === 'normal') return false;
  if (input.isRamadan) return true;
  // Eid and Tashreeq: a weekly fasting day never starts a fast by itself.
  if (input.dateIso && isFastingProhibited(input.dateIso)) return false;
  if (Array.isArray(input.fastingDays) && input.fastingDays.includes(input.weekday)) {
    return true;
  }
  // White Days never auto-activate. Arafah/Ashura only count when the caller passes them
  // explicitly (after the user's yes); date detection alone only auto-activates Ramadan.
  if (input.specialFastAr !== undefined) {
    return input.specialFastAr !== 'الأيام البيض' && Boolean(input.specialFastAr);
  }
  if (input.dateIso) {
    return getSpecialFastDay(input.dateIso, input.timeZone)?.id === 'ramadan';
  }
  return false;
}

