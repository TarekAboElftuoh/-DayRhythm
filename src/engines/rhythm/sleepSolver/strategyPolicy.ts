import { SLEEP_TIMING, type NightPlan, type SleepRules } from './solverTypes';

export const plannedNapCredit = (rules: SleepRules): number =>
  rules.sleepStrategy === 'biphasic_qailulah' ? 25 : 0;

export function nightCreditTarget(rules: SleepRules, napCredit: number): number {
  switch (rules.sleepStrategy ?? SLEEP_TIMING.sleepStrategy) {
    case 'anchor_early_bed':
      return rules.targetSleepMin + 90;
    case 'biphasic_qailulah':
      return Math.max(rules.coreFloorMin ?? SLEEP_TIMING.coreFloorMin, rules.targetSleepMin - napCredit);
    case 'night_only_strict':
      return rules.targetSleepMin;
  }
}

/** Limit advances against the previous real bedtime-to-Fajr interval. */
export function continuityBed(
  earliest: number,
  end: number,
  fajr: number,
  latency: number,
  rules: SleepRules,
  previous?: NightPlan
): number {
  if (!previous || previous.sleepMin === 0) return earliest;
  const advanceLimit = fajr - previous.bedLeadBeforeFajrMin -
    (rules.continuityMaxStepMin ?? SLEEP_TIMING.continuityMaxStepMin);
  return Math.max(earliest, Math.min(advanceLimit, end - latency));
}
