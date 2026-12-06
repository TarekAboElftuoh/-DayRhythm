import type { SeasonalSleepMode } from '../../../types/rhythm/plan';
import type { WorkDayNapPolicy } from '../../../types/rhythm/profile';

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
  bedAfterIshaMin: number;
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

export const DEFAULT_SLEEP_RULES: SleepRules = {
  targetSleepMin: 450,
  fastingWakeLeadMin: 45,
  normalWakeLeadMin: 15,
  bedAfterIshaMin: 30,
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
  sleepEndMin: number;
  availableNightMin: number;
  nightSleepMin: number;
  deficitMin: number;
  /** Clock change between the two days (DST), in minutes. */
  dstShiftMin: number;
}

export interface SleepDayPlan {
  /** The night that ends on this day. */
  night: NightPlan;
  nap: SleepBlock | null;
  rest: SleepBlock | null;
}
