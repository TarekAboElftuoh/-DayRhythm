import { addDaysIso } from '../engines/schedule/travelPause';
import { applyRemoteHydration, mergeRemoteDay } from '../engines/hydration/hydrationRemoteDays';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { getLast7DayLabels } from '../utils/appHelpers/hydration';
import type { HydrationDayLog } from '../types/dayrhythm';

/**
 * Applies a `water:<date>` frame. Returns the same list when nothing changes.
 * Cups only: this device's plan owns the target.
 */
export function applyWaterDelta(
  history: HydrationDayLog[], dateKey: string, payload: Record<string, unknown>, timeZone: string,
): HydrationDayLog[] {
  const cups = {
    cupsLogged: Number(payload.cupsLogged) || 0,
    slotOpIds: payload.slotOpIds as string[] | undefined,
    removedOpIds: payload.removedOpIds as string[] | undefined,
    updatedAtMs: Number(payload.hydrationUpdatedAtMs ?? payload.updatedAtMs) || 0,
  };
  const current = history.find((day) => day.dateKey === dateKey);
  if (current) {
    const merged = mergeRemoteDay(current, cups);
    return merged === current ? history : history.map((day) => (day === current ? merged : day));
  }
  // Just after midnight another device can log into a day this window has not rolled to yet.
  const last = history.at(-1)?.dateKey;
  const today = getDateIsoInTimeZone(timeZone);
  if (!last || dateKey !== today || dateKey < addDaysIso(last, 1)) return history;
  return applyRemoteHydration(history, { ...cups, dateKey }, today, getLast7DayLabels(timeZone));
}
