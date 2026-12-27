import { useMemo } from 'react';
import { getDateIsoInTimeZone } from '../../../engines/prayerEngine';
import { QUICK_DATES } from '../taskScrub';

/** Returns ISO dates aligned to QUICK_DATES indices (`''` = no date). */
export function useQuickDates(tz: string, todayIso: string): string[] {
  return useMemo(
    () => QUICK_DATES.map((c) => (c.days === null ? '' : getDateIsoInTimeZone(tz, new Date(Date.now() + c.days * 86_400_000)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tz, todayIso],
  );
}
