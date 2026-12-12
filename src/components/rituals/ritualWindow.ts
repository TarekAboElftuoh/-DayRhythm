import type { PrayerTimeItem } from '../../types/rhythm/core';
import type { DayTask } from '../../types/rhythm/dayTask';
import type { DynamicHabit } from '../../types/rhythm/habits';
import { saveJson } from '../../utils/persistedSetter';

/** Pure ritual gating and summaries. Prayer times are only read, never changed. */

export type RitualKind = 'morning' | 'night';
export type RitualDismissals = Partial<Record<RitualKind, string>>;

export const LS_RITUAL_DISMISS = 'dr.ritualDismiss.v1';
export const ARCHIVE_LIST = 'أرشيف';

const adhan = (prayers: readonly PrayerTimeItem[], id: PrayerTimeItem['id']): number | undefined =>
  prayers.find((p) => p.id === id)?.adhanMinutes;

/** Morning: wake → Dhuhr adhan. Night: Isha adhan → midnight. Anything else is no ritual. */
export function activeRitualWindow(
  nowMin: number, dayStartMin: number, prayers: readonly PrayerTimeItem[],
): RitualKind | null {
  const dhuhr = adhan(prayers, 'dhuhr');
  const isha = adhan(prayers, 'isha');
  if (dhuhr === undefined || isha === undefined) return null;
  if (nowMin >= dayStartMin && nowMin < dhuhr) return 'morning';
  return nowMin >= isha && nowMin < 1440 ? 'night' : null;
}

/** Open tasks midnight rollover moved onto today and the user has not triaged yet. */
export const carriedTasks = (tasks: readonly DayTask[], todayIso: string): DayTask[] =>
  tasks.filter((t) => !t.deleted && !t.completed && t.rolledOver === true
    && t.scheduledDate === todayIso && t.gridVisibility !== 'hidden');

export interface VisibleRitualInput {
  nowMin: number;
  dayStartMin: number;
  prayers: readonly PrayerTimeItem[];
  todayIso: string;
  carriedCount: number;
  dismissed: RitualDismissals;
}

export function visibleRitual(i: VisibleRitualInput): RitualKind | null {
  const kind = activeRitualWindow(i.nowMin, i.dayStartMin, i.prayers);
  if (!kind || i.dismissed[kind] === i.todayIso) return null;
  return kind === 'morning' && i.carriedCount === 0 ? null : kind;
}

export function loadDismissals(): RitualDismissals {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LS_RITUAL_DISMISS) ?? 'null');
    if (!raw || typeof raw !== 'object') return {};
    const morning: unknown = Reflect.get(raw, 'morning');
    const night: unknown = Reflect.get(raw, 'night');
    return { ...(typeof morning === 'string' && { morning }), ...(typeof night === 'string' && { night }) };
  } catch {
    return {};
  }
}

/** Call from the dismiss button only. */
export const saveDismissals = (next: RitualDismissals): void => saveJson(LS_RITUAL_DISMISS)(next);

export interface DaySummary { done: number; open: number; habits: number }

export function daySummary(
  tasks: readonly DayTask[], habits: readonly DynamicHabit[], todayIso: string,
  dateOf: (ms: number) => string,
): DaySummary {
  const live = tasks.filter((t) => !t.deleted);
  return {
    done: live.filter((t) => t.completed && t.completedAt !== undefined && dateOf(t.completedAt) === todayIso).length,
    open: live.filter((t) => !t.completed && t.scheduledDate === todayIso).length,
    habits: habits.filter((h) => h.completedDates.includes(todayIso)).length,
  };
}
