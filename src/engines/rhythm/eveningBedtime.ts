/**
 * Last night's bedtime, as that evening planned it. The morning plan only estimates it (`previousBedtimeAbsMin`), and the
 * two can differ by hours after a late shift, which would lose a dose that is still due after midnight.
 */
import type { DailyRhythmPlan, LifeProfile } from '../../types/dayrhythm';
import { addDaysIso } from '../schedule/travelPause';
import { buildDayContext, profileLocationOf } from './dayContext';

/** Evenings seen live: they include that day's events, which a rebuilt plan does not know. */
const live = new Map<string, number>();
let rebuiltFor: LifeProfile | undefined;
const rebuilt = new Map<string, number | undefined>();

export function rememberEvening(dateIso: string, plan: Pick<DailyRhythmPlan, 'bedtimeAbsMin'>): void {
  if (plan.bedtimeAbsMin === undefined) return;
  const keepFrom = addDaysIso(dateIso, -1);
  for (const iso of live.keys()) if (iso < keepFrom) live.delete(iso);
  live.set(dateIso, plan.bedtimeAbsMin);
}

/** A fresh start: only rebuilt evenings remain. */
export const forgetEvenings = (): void => { live.clear(); rebuilt.clear(); };

export function lastNightBedAbs(
  todayIso: string, plan: Pick<DailyRhythmPlan, 'previousBedtimeAbsMin'>, profile: LifeProfile | undefined,
): number | undefined {
  const iso = addDaysIso(todayIso, -1);
  const seen = live.get(iso);
  if (seen !== undefined) return seen;
  if (!profile?.currentTimeZone || iso === todayIso) return plan.previousBedtimeAbsMin;
  if (rebuiltFor !== profile) { rebuilt.clear(); rebuiltFor = profile; }
  if (!rebuilt.has(iso)) {
    rebuilt.set(iso, buildDayContext({
      iso, location: profileLocationOf(profile), timeZone: profile.currentTimeZone, profile,
    }).plan.bedtimeAbsMin);
  }
  return rebuilt.get(iso) ?? plan.previousBedtimeAbsMin;
}
