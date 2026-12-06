import { placeEarliest } from './restPlacement';
import { SLEEP_TIMING, type DayAnchors, type SleepBlock, type SleepRules, type Span } from './solverTypes';

function findCore(
  day: DayAnchors, rules: SleepRules, floor: number, busy: Span[]
): SleepBlock | null {
  const latency = rules.sleepLatencyMin ?? SLEEP_TIMING.sleepLatencyMin;
  const from = Math.max(0, day.fajrEndMin + (rules.postFajrDelayMin ?? SLEEP_TIMING.postFajrDelayMin));
  for (const sleepMin of new Set([450, 360, floor])) {
    if (sleepMin < floor) continue;
    const durationMin = sleepMin + latency;
    const startMin = placeEarliest(from, day.maghribMin, durationMin, busy, rules.gapMin);
    if (startMin !== null) return { startMin, durationMin, sleepMin, isCore: true };
  }
  return null;
}

export function enforceCoreFloor(day: DayAnchors, rules: SleepRules, nightCredit: number) {
  const floor = rules.coreFloorMin ?? SLEEP_TIMING.coreFloorMin;
  const coreShortfallMin = Math.max(0, floor - nightCredit);
  if (coreShortfallMin === 0) {
    return { core: null, coreFeasible: true, coreShortfallMin: 0 };
  }
  const buffer = Math.max(0, (rules.postEventBufferMin ?? SLEEP_TIMING.postEventBufferMin) - rules.gapMin);
  const busy = [
    ...day.prayerBusy,
    ...[...day.workBusy, ...day.eventBusy].map(([start, end]): Span => [start, end + buffer]),
  ];
  const core = findCore(day, rules, floor, [...busy, ...day.sunBusy]) ??
    (day.sunBusy.length > 0 ? findCore(day, rules, floor, busy) : null);
  if (core) return { core, coreFeasible: true, coreShortfallMin: 0 };
  return {
    core: null,
    coreFeasible: false,
    coreShortfallMin,
    conflictWarningAr: `لا توجد نافذة نوم متصل تكفي ${floor} د. ينقص النوم الأساسي ${coreShortfallMin} د.`,
  };
}
