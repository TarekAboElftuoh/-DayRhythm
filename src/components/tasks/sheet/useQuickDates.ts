import { useMemo } from 'react';
import { addDaysToIso } from '../../../engines/rhythm/dayContext';
import { QUICK_DATES } from '../taskScrub';

/** Returns ISO dates aligned to QUICK_DATES indices (`''` = no date). */
export function useQuickDates(todayIso: string): string[] {
  return useMemo(
    () => QUICK_DATES.map((c) => (c.days === null ? '' : addDaysToIso(todayIso, c.days))),
    [todayIso],
  );
}
