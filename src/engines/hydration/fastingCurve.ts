import { planCupCounts, placeCups } from './cupPlacer';
import type { hydrationRules } from './hydrationRules';
import type { PrayerBlockedWindow } from './prayerAwareScheduler';

/** Suhoor : evening share. The evening window runs Maghrib -> bed cutoff, spread evenly across Isha. */
const WEIGHTS = [1, 3];
/** Extra cups go to the evening first, then Suhoor. */
const OVERFLOW = [1, 0];
/**
 * [gap index, minutes dry before bed], tried in order: the comfort gap at 2 h then 90 min,
 * then the floor gap over the widest evening so cups still spread. Last resort on short nights: 60 min dry.
 * A night still short reports the rest.
 */
const TIERS: readonly (readonly [number, number])[] = [[0, 120], [0, 90], [1, 90], [0, 60], [1, 60]];

interface FastingCurveInput {
  target: number;
  dayStart: number;
  fajr: number;
  maghrib: number;
  bed: number;
  gaps: readonly number[];
  prayers: readonly PrayerBlockedWindow[];
  rules: ReturnType<typeof hydrationRules>;
}

interface FastingCurveCups {
  suhoor: number[];
  iftar?: number;
  iftarElectrolyte: boolean;
  afterIftar: number[];
}

export function fastingCurve({ target, dayStart, fajr, maghrib, bed, gaps, prayers, rules }: FastingCurveInput): FastingCurveCups {
  const { steps, canBreakFast } = rules;
  const iftar = canBreakFast && maghrib >= fajr && maghrib >= dayStart && maghrib < bed ? maghrib : undefined;
  const suhoorEnd = Math.min(fajr - 10, maghrib - 1);
  const suhoor = dayStart < fajr - 15 ? steps(dayStart + 5, suhoorEnd, true) : [];
  const maghribPrayer = prayers.find((p) => p.prayerId === 'maghrib');
  const maghribEnd = maghribPrayer && maghribPrayer.endMin < maghrib
    ? maghribPrayer.endMin + 1440 : maghribPrayer?.endMin ?? maghrib;
  const afterMaghrib = Math.max(maghribEnd, fajr, dayStart);
  let result: FastingCurveCups = { suhoor: [], iftar, iftarElectrolyte: !suhoor.length, afterIftar: [] };

  for (const [tier, buffer] of TIERS) {
    const gap = gaps[Math.min(tier, gaps.length - 1)];
    const cutoff = bed - buffer;
    const beforeIftar = iftar === undefined ? suhoor : suhoor.filter(({ minute }) => minute <= iftar - gap);
    const wake = (iftar === undefined || target > 1) ? beforeIftar[0]?.minute : undefined;
    const waterStart = Math.max(afterMaghrib, (iftar ?? -Infinity) + gap);
    const windows = [
      wake === undefined ? [] : beforeIftar.filter(({ minute }) => minute >= wake + gap),
      steps(waterStart, cutoff),
    ];
    const reserved = [Number(wake !== undefined), Number(iftar !== undefined)];
    const counts = planCupCounts(target, WEIGHTS, windows, gap, OVERFLOW, reserved);
    const [early, evening] = placeCups(windows, counts.map((count, i) => count - reserved[i]), gap);
    result = {
      suhoor: wake === undefined ? [] : [wake, ...early],
      iftar,
      iftarElectrolyte: beforeIftar.length === 0,
      afterIftar: evening,
    };
    if (counts.reduce((sum, count) => sum + count, 0) === target) return result;
  }
  return result;
}
