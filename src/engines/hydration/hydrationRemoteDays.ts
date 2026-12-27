import type { HydrationDayLog } from '../../types/dayrhythm';
import {
  addDaysIso,
  dayCupIds,
  daysBetween,
  emptyHydrationDay,
  MAX_DAY_SLOTS,
  sameHydrationDay,
  withCupIds,
  withRealDateKeys,
} from './hydrationDays';
import { mergeHydrationTodaySlots } from './hydrationSlotMerge';

export interface RemoteCups {
  cupsLogged: number;
  slotOpIds?: string[];
  removedOpIds?: string[];
  updatedAtMs: number;
}

/** Merges another device's cups into a local day; returns the same day when nothing changes. */
export function mergeRemoteDay(day: HydrationDayLog, remote: RemoteCups): HydrationDayLog {
  const merged = mergeHydrationTodaySlots(
    {
      dateKey: day.dateKey,
      targetCups: day.targetCups,
      cupsLogged: day.cupsLogged,
      slotOpIds: dayCupIds(day),
      removedOpIds: day.removedOpIds,
      updatedAtMs: day.hydrationUpdatedAtMs ?? 0,
    },
    { ...remote, dateKey: day.dateKey, targetCups: day.targetCups }
  );
  const next: HydrationDayLog = {
    ...day,
    cupsLogged: merged.cupsLogged,
    slots: merged.slots,
    slotOpIds: merged.slotOpIds,
    removedOpIds: merged.removedOpIds,
    hydrationUpdatedAtMs: merged.updatedAtMs,
  };
  return sameHydrationDay(day, next) ? day : next;
}

/** Past days sync as counts only; cups are added, never taken away. */
function raiseToCount(day: HydrationDayLog, count: number): HydrationDayLog {
  if (!(count > day.cupsLogged)) return day;
  const ids = dayCupIds(day);
  let missing = count - day.cupsLogged;
  for (let i = 0; missing > 0 && i < MAX_DAY_SLOTS; i++) {
    if (!ids[i]) {
      ids[i] = `legacy_s${i}`;
      missing--;
    }
  }
  return withCupIds(day, ids);
}

/** Applies a cloud settings snapshot to the 7-day window, aligned by date. */
export function applyRemoteHydration(
  prev: HydrationDayLog[],
  remote: RemoteCups & { dateKey?: string; targetCups?: number; weeklyCounts?: number[] },
  todayIso: string,
  labels: string[]
): HydrationDayLog[] {
  const dated = withRealDateKeys(prev, addDaysIso(todayIso, -1));
  const prevLast = dated[dated.length - 1];
  const todayKey = prevLast && prevLast.dateKey > todayIso ? prevLast.dateKey : todayIso;
  const byDate = new Map(dated.map((d) => [d.dateKey, d]));
  const fallbackTarget = prevLast?.targetCups || remote.targetCups || 13;
  const remoteDate = remote.dateKey || todayKey;

  const next = labels.map((labelAr, idx) => {
    const dateKey = addDaysIso(todayKey, idx - (labels.length - 1));
    const local = byDate.get(dateKey);
    const day = local ? { ...local, labelAr } : emptyHydrationDay(dateKey, labelAr, fallbackTarget);
    if (dateKey === remoteDate) return mergeRemoteDay(day, remote);
    const count = remote.weeklyCounts?.[labels.length - 1 + daysBetween(remoteDate, dateKey)];
    return raiseToCount(day, count ?? 0);
  });

  const unchanged =
    next.length === prev.length &&
    next.every((d, i) => d.labelAr === prev[i].labelAr && sameHydrationDay(d, prev[i]));
  return unchanged ? prev : next;
}

/** Merges a backed-up 7-day window into the local one by date; logged cups are never dropped. */
export function mergeHydrationHistory(prev: HydrationDayLog[], backup: HydrationDayLog[]): HydrationDayLog[] {
  if (prev.length === 0 || backup.length === 0) return prev.length ? prev : backup;
  const localLast = prev[prev.length - 1].dateKey;
  const local = withRealDateKeys(prev, localLast);
  const saved = withRealDateKeys(backup, local[local.length - 1].dateKey);
  const lastLocal = local[local.length - 1];
  const lastSaved = saved[saved.length - 1].dateKey;
  const endKey = lastSaved > lastLocal.dateKey ? lastSaved : lastLocal.dateKey;
  const localByDate = new Map(local.map((d) => [d.dateKey, d]));
  const savedByDate = new Map(saved.map((d) => [d.dateKey, d]));

  const next = prev.map(({ labelAr }, idx) => {
    const dateKey = addDaysIso(endKey, idx - (prev.length - 1));
    const mine = localByDate.get(dateKey);
    const theirs = savedByDate.get(dateKey);
    if (!theirs) return mine ? { ...mine, labelAr } : emptyHydrationDay(dateKey, labelAr, lastLocal.targetCups);
    if (!mine) return { ...theirs, labelAr };
    return mergeRemoteDay(
      { ...mine, labelAr },
      {
        cupsLogged: theirs.cupsLogged,
        // Always positional ids, so an old copy without them can't trigger the legacy decrement.
        slotOpIds: dayCupIds(theirs),
        removedOpIds: theirs.removedOpIds,
        updatedAtMs: theirs.hydrationUpdatedAtMs ?? 0,
      }
    );
  });

  const unchanged = next.every((d, i) => d.labelAr === prev[i].labelAr && sameHydrationDay(d, prev[i]));
  return unchanged ? prev : next;
}
