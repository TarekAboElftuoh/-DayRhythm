import { planCupCounts, placeCups } from './cupPlacer';
import { PRE_ADHAN_BLOCK_MIN } from './prayerAwareScheduler';
import { ishaWindow, type hydrationRules } from './hydrationRules';
import type { PrayerBlockedWindow } from './prayerAwareScheduler';

const WEIGHTS = [225, 225, 550];
const OVERFLOW = [2, 0, 1];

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
  const ishaPrayer = prayers.find((p) => p.prayerId === 'isha');
  const isha = ishaPrayer && ishaWindow(ishaPrayer, maghrib);
  const ishaLimit = isha ? isha.startMin + PRE_ADHAN_BLOCK_MIN - 5 : Infinity;
  const afterMaghrib = Math.max(maghribEnd, fajr, dayStart);
  let result: FastingCurveCups = { suhoor: [], iftar, iftarElectrolyte: !suhoor.length, afterIftar: [] };

  for (const buffer of [120, 90]) {
    const cutoff = bed - buffer;
    for (const gap of gaps) {
      const beforeIftar = iftar === undefined ? suhoor : suhoor.filter(({ minute }) => minute <= iftar - gap);
      const wake = (iftar === undefined || target > 1) ? beforeIftar[0]?.minute : undefined;
      const waterStart = Math.max(afterMaghrib, (iftar ?? -Infinity) + gap);
      const windows = [
        wake === undefined ? [] : beforeIftar.filter(({ minute }) => minute >= wake + gap),
        steps(waterStart, Math.min(cutoff, ishaLimit), true),
        isha ? steps(Math.max(waterStart, isha.endMin), cutoff) : [],
      ];
      const reserved = [Number(wake !== undefined), Number(iftar !== undefined), 0];
      const counts = planCupCounts(target, WEIGHTS, windows, gap, OVERFLOW, reserved);
      const [early, atIftar, evening] = placeCups(windows, counts.map((count, i) => count - reserved[i]), gap);
      result = {
        suhoor: wake === undefined ? [] : [wake, ...early],
        iftar,
        iftarElectrolyte: beforeIftar.length === 0,
        afterIftar: [...atIftar, ...evening],
      };
      if (counts.reduce((sum, count) => sum + count, 0) === target) return result;
    }
  }
  return result;
}
