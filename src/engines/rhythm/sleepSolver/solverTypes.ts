import type { SeasonalSleepMode } from '../../../types/rhythm/plan';
import type { SleepStrategy, WorkDayNapPolicy } from '../../../types/rhythm/profile';

/** Half-open [start, end) in minutes of one day. */
export type Span = [number, number];

/** Everything the solver needs to know about one calendar day. */
export interface DayAnchors {
  fajrMin: number;
  fajrEndMin: number;
  sunriseMin: number;
  dhuhrMin: number;
  dhuhrEndMin: number;
  asrMin: number;
  maghribMin: number;
  /** Past 1440 when Isha falls after midnight (it still belongs to this evening). */
  ishaMin: number;
  ishaEndMin: number;
  dateIso?: string;
  timeZone?: string;
  utcOffsetMin: number;
  isFasting: boolean;
  isRamadan: boolean;
  isWorkDay: boolean;
  /** The work shift runs past midnight (e.g. 22:00-06:00). */
  overnightShift?: boolean;
  workEndMin: number;
  prayerBusy: Span[];
  workBusy: Span[];
  eventBusy: Span[];
  sunBusy: Span[];
  /** End of the morning sun session; null when there is none. */
  morningSunEndMin: number | null;
}

export interface SleepRules {
  targetSleepMin: number;
  fastingWakeLeadMin: number;
  normalWakeLeadMin: number;
  sleepLatencyMin?: number;
  postIshaWindDownMin?: number;
  postEventBufferMin?: number;
  napLatencyMin?: number;
  postFajrDelayMin?: number;
  coreFloorMin?: number;
  continuityMaxStepMin?: number;
  sleepStrategy?: SleepStrategy;
  taraweehBedMin: number;
  shortNightMin: number;
  /** A night short by this much or less counts as on target. */
  shortfallToleranceMin: number;
  gapMin: number;
  sleepRestMode: 'after_sun';
  sleepPriority: 'nap_first';
  preIshaSleep: false;
  workDayNapPolicy: WorkDayNapPolicy;
  sunnahNapMin: number;
}

export const SLEEP_TIMING = {
  sleepLatencyMin: 15,
  postIshaWindDownMin: 10,
  postEventBufferMin: 30,
  napLatencyMin: 5,
  postFajrDelayMin: 20,
  coreFloorMin: 270,
  continuityMaxStepMin: 30,
  sleepStrategy: 'night_only_strict',
} satisfies Partial<SleepRules>;

export const DEFAULT_SLEEP_RULES: SleepRules = {
  ...SLEEP_TIMING,
  targetSleepMin: 450,
  fastingWakeLeadMin: 45,
  normalWakeLeadMin: 15,
  taraweehBedMin: 90,
  shortNightMin: 330,
  shortfallToleranceMin: 20,
  gapMin: 5,
  sleepRestMode: 'after_sun',
  sleepPriority: 'nap_first',
  preIshaSleep: false,
  workDayNapPolicy: 'nap_25',
  sunnahNapMin: 0,
};

export interface SleepBlock {
  startMin: number;
  durationMin: number;
  sleepMin: number;
  isCore?: true;
}

/** One evening and the wake-up that follows it. Minutes are wall clock, wrapped to 0..1439. */
export interface NightPlan {
  mode: SeasonalSleepMode;
  wakeMin: number;
  earliestBedtimeMin: number;
  bedtimeMin: number;
  /** Unwrapped evening wall minute, preserving post-midnight bedtimes. */
  bedAbsMin: number;
  /** Real elapsed minutes from evening midnight, including the chosen side of a DST fold. */
  bedRealMin: number;
  earliestBedRealMin: number;
  earliestContinuousBedRealMin: number;
  bedLeadBeforeFajrMin: number;
  sleepEndMin: number;
  availableNightMin: number;
  nightSleepMin: number;
  durationMin: number;
  sleepMin: number;
  deficitMin: number;
  /** Clock change between the two days (DST), in minutes. */
  dstShiftMin: number;
}

export interface SleepDayPlan {
  /** The night that ends on this day. */
  night: NightPlan;
  nap: SleepBlock | null;
  rest: SleepBlock | null;
  coreFeasible: boolean;
  coreShortfallMin: number;
  conflictWarningAr?: string;
}
