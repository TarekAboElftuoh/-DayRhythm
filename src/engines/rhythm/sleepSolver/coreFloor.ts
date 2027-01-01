import { MIN_REST_MIN, placeEarliest } from './restPlacement';
import { SLEEP_TIMING, type DayAnchors, type SleepBlock, type SleepRules, type Span } from './solverTypes';

const OVERSHOOT_MAX_MIN = 45;

function findCore(
  day: DayAnchors, rules: SleepRules, floor: number, busy: Span[], needMin: number
): SleepBlock | null {
  // Largest rung that doesn't overshoot what the night left unslept by more than 45 min.
  const fits = [450, 360, floor].filter((r) => r >= floor && r <= needMin + OVERSHOOT_MAX_MIN);
  const rungs = [...new Set(fits.length ? fits : [floor])].sort((a, b) => b - a);
  const latency = rules.sleepLatencyMin ?? SLEEP_TIMING.sleepLatencyMin;
  const from = Math.max(0, day.fajrEndMin + (rules.postFajrDelayMin ?? SLEEP_TIMING.postFajrDelayMin));
  for (const rung of rungs) {
    // Never more than the night left unslept.
    const sleepMin = Math.min(rung, needMin);
    const durationMin = sleepMin + latency;
    const startMin = placeEarliest(from, day.maghribMin, durationMin, busy, rules.gapMin);
    if (startMin !== null) return { startMin, durationMin, sleepMin, isCore: true };
  }
  return null;
}

export function enforceCoreFloor(day: DayAnchors, rules: SleepRules, nightCredit: number) {
  // A target under the floor is the user's own choice: never force more sleep than they asked for.
  const floor = Math.min(rules.coreFloorMin ?? SLEEP_TIMING.coreFloorMin, rules.targetSleepMin);
  const coreShortfallMin = Math.max(0, floor - nightCredit);
  if (coreShortfallMin === 0) {
    return { core: null, coreFeasible: true, coreShortfallMin: 0 };
  }
  const buffer = Math.max(0, (rules.postEventBufferMin ?? SLEEP_TIMING.postEventBufferMin) - rules.gapMin);
  const busy = [
    ...day.prayerBusy,
    ...[...day.workBusy, ...day.eventBusy].map(([start, end]): Span => [start, end + buffer]),
  ];
  const needMin = rules.targetSleepMin - nightCredit;
  if (needMin < MIN_REST_MIN) return { core: null, coreFeasible: true, coreShortfallMin: 0 };
  const core = findCore(day, rules, floor, [...busy, ...day.sunBusy], needMin) ??
    (day.sunBusy.length > 0 ? findCore(day, rules, floor, busy, needMin) : null);
  if (core) return { core, coreFeasible: true, coreShortfallMin: 0 };
  return {
    core: null,
    coreFeasible: false,
    coreShortfallMin,
    conflictWarningAr: `لا توجد نافذة نوم متصل تكفي ${floor} د. ينقص النوم الأساسي ${coreShortfallMin} د.`,
  };
}
