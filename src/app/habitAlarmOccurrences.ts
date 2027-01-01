import type { DailyRhythmPlan, DynamicHabit, HabitSunSessions, LifeProfile, PrayerTimeItem, ResolvedHabitPlacement, TravelState } from '../types/dayrhythm';
import { addDaysToIso, buildDayContext, profileLocationOf } from '../engines/rhythm/dayContext';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { filterTravelPausedHabits, resolveLocationOn } from '../engines/schedule/travelPause';
import { habitPauseForPlan, isHabitPausedOrSkippedOn } from '../engines/rhythm/habitPause';
import { isSkippedOnFasting, resolvePinnedSlots } from '../engines/rhythm/habitPriority';
import { isHabitCadenceDue, resolveHabitAlarmMin } from '../engines/rhythm/habitSchedule';
import { currentHabitYearEnv } from '../engines/rhythm/habitYearCheck';
import { absoluteBedtime, civilMinute } from '../engines/rhythm/sleepHabitWindow';
import { resolveHabitFallbackStartMin } from './habitUpcoming';
import { addDismissedKeys, buildOccurrenceKey, FIRED_KEYS_STORAGE_KEY } from './alarmOccurrenceGuard';
import { magnetOccurrenceKey } from './magnetRingLedger';
import { removeQueuedAlerts } from './alertQueue';
import { cancelSnoozeTimersForTarget } from './alertSnoozeTimers';
import { closeNativeCard } from '../utils/deviceHelpers';
import { saveDismissedKeyToCloud } from '../services/cloudState/alarms';
import { commitAlertDone } from './commitAlertDone';
import type { ActiveAlertRef } from './alertMatch';

interface Day {
  todayIso: string;
  weekday: number;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  sunSessions?: HabitSunSessions;
}
interface Input extends Day {
  profile: LifeProfile;
  habits: DynamicHabit[];
  travelState: TravelState;
  resolved?: ResolvedHabitPlacement[];
  /** Queues a later day: nothing is remembered, and the night before it belongs to today's own list. */
  ahead?: boolean;
}

const nights = new Map<string, { day: Day; profile: LifeProfile }>();
/** Date -> occurrence key -> wall minute it rings (magnet keys do not carry it). */
const knownKeys = new Map<string, Map<string, number>>();

export const HABIT_REMINDERS_CLEARED_EVENT = 'dayrhythm:habit-reminders-cleared';
export interface HabitRemindersCleared { habitId: string; dateIso: string; keys: string[] }

export function isHabitOccurrenceOn(key: string, habitId: string, dateIso: string): boolean {
  const suffix = `_${dateIso}_`;
  const prefix = `habit_${habitId}`;
  return [prefix, `${prefix}@${addDaysToIso(dateIso, -1)}`].some((id) =>
    key.startsWith(id + suffix) && /^-?\d+$/.test(key.slice(id.length + suffix.length)));
}

/** Dismisses only reminders that already rang, so undoing "done" leaves later ones armed.
 * `completedDates` is what keeps the later ones silent while the habit stays done. */
export function dismissHabitReminders(habitId: string, dateIso: string, timeZone: string): void {
  const today = getDateIsoInTimeZone(timeZone);
  const nowMin = dateIso === today ? getNowMinutesInTimeZone(timeZone) : dateIso < today ? Infinity : -Infinity;
  const keys = new Set([...knownKeys.get(dateIso) ?? []]
    .filter(([key, minute]) => minute <= nowMin && isHabitOccurrenceOn(key, habitId, dateIso))
    .map(([key]) => key));
  try {
    const fired: unknown = JSON.parse(window.sessionStorage.getItem(FIRED_KEYS_STORAGE_KEY) ?? '[]');
    if (Array.isArray(fired)) for (const key of fired) {
      if (typeof key === 'string' && isHabitOccurrenceOn(key, habitId, dateIso)) keys.add(key);
    }
  } catch { /* Session storage may be unavailable. */ }
  removeQueuedAlerts((item) => {
    const key = item.occurrenceKey;
    if (key && !isHabitOccurrenceOn(key, habitId, dateIso)) return false;
    if (!key && item.habitId !== habitId && item.blockId !== `habit_${habitId}`) return false;
    if (key) keys.add(key);
    return true;
  });
  cancelSnoozeTimersForTarget({ habitId });
  addDismissedKeys([...keys]);
  for (const key of keys) closeNativeCard(key);
  window.dispatchEvent?.(new CustomEvent<HabitRemindersCleared>(HABIT_REMINDERS_CLEARED_EVENT, {
    detail: { habitId, dateIso, keys: [...keys] },
  }));
}

export function closeCompletedHabitAlert(
  { habitId, dateIso, keys }: HabitRemindersCleared,
  active: (ActiveAlertRef & { habitId?: string }) | null,
  timeZone: string, uid: string, clientId: string, closeUi: () => void,
): void {
  const key = active?.occurrenceKey;
  const matches = active && (key ? isHabitOccurrenceOn(key, habitId, dateIso) :
    (active.habitId === habitId || active.blockId === `habit_${habitId}`) &&
      getDateIsoInTimeZone(timeZone, new Date(active.createdAtMs)) === dateIso);
  if (uid) for (const knownKey of keys) {
    if (!matches || knownKey !== key) void saveDismissedKeyToCloud(uid, knownKey);
  }
  if (!matches) return;
  closeNativeCard(key || active.id);
  commitAlertDone({ occurrenceKey: key, alertId: active.id, effectiveUid: uid, clientId, closeUi });
}

/** Keep the evening's live plan through midnight. Reconstruct it on a cold start. */
function previousNight(input: Input): Day | undefined {
  const iso = addDaysToIso(input.todayIso, -1);
  const previous = nights.get(iso);
  if (previous?.profile === input.profile) return absoluteBedtime(previous.day.plan) >= 1440 ? previous.day : undefined;
  if ((input.plan.previousBedtimeAbsMin ?? 0) < 1440) return;
  const env = currentHabitYearEnv();
  const location = resolveLocationOn(input.travelState, profileLocationOf(input.profile), iso);
  const day = buildDayContext({
    iso, location, timeZone: location.timeZone || input.profile.currentTimeZone, profile: input.profile,
    travelState: input.travelState, sunSettings: env?.sunSettings, specialFastDecisions: env?.specialFastDecisions,
  });
  return { ...day, todayIso: iso, plan: { ...day.plan, bedtimeAbsMin: input.plan.previousBedtimeAbsMin,
    tomorrowPrayers: input.prayers, wakeMin: input.plan.dayStartMin, isFastingTomorrow: input.plan.isFastingToday } };
}

/** Cadence belongs to the evening. Delivery, deduplication and wall minutes belong to the actual start date. */
export function habitAlarmOccurrences(input: Input) {
  if (!input.ahead) for (const iso of knownKeys.keys()) if (iso < addDaysToIso(input.todayIso, -1)) knownKeys.delete(iso);
  const hasSleep = !input.ahead && input.habits.some((h) => h.magnet?.period === 'sleep' || h.magnet?.untilPeriod === 'sleep');
  const previous = hasSleep ? previousNight(input) : undefined;
  if (hasSleep) {
    nights.set(input.todayIso, { day: input, profile: input.profile });
    for (const iso of nights.keys()) if (iso !== input.todayIso && iso !== addDaysToIso(input.todayIso, -1)) nights.delete(iso);
  }
  return (previous ? [previous, input] : [input]).flatMap((day) => {
    const carry = day.todayIso !== input.todayIso;
    const habits = filterTravelPausedHabits(input.habits, input.travelState, day.todayIso);
    const pinned = resolvePinnedSlots({ ...day, profile: input.profile, habits });
    return habits.flatMap((habit) => {
      const slot = pinned.get(habit.id);
      if (carry && slot?.occurrenceIso !== input.todayIso) return [];
      if (slot?.blocked || habit.status !== 'active' || habit.completedDates.includes(day.todayIso)) return [];
      if (isSkippedOnFasting(habit, day.plan) || !isHabitCadenceDue(habit, day.todayIso, day.weekday)) return [];
      // The evening's plan decides, including for a start after its midnight.
      const pause = habitPauseForPlan(input.profile.habitPause, day.plan, day.todayIso);
      if (isHabitPausedOrSkippedOn(habit, day.todayIso, pause)) return [];
      const listed = carry ? undefined : input.resolved;
      const placement = listed?.find((r) => r.habit.id === habit.id);
      if (placement?.dueToday && !placement.slot) return [];
      const start = slot?.startMin ?? resolveHabitFallbackStartMin(listed, habit.id)
        ?? resolveHabitAlarmMin(habit, day.todayIso, day.prayers, day.plan, input.profile, day.sunSessions, pinned);
      if (start === null) return [];
      const { occurrenceIso, minute } = civilMinute(day.todayIso, start);
      if (habit.completedDates.includes(occurrenceIso) || isHabitPausedOrSkippedOn(habit, occurrenceIso, pause)) return [];
      const ledgerId = occurrenceIso === day.todayIso ? habit.id : habit.id + '@' + day.todayIso;
      const occurrenceKey = slot?.tier === 'linked'
        ? magnetOccurrenceKey(ledgerId, occurrenceIso)
        : buildOccurrenceKey(`habit_${ledgerId}`, occurrenceIso, minute);
      if (!input.ahead) {
        const keys = knownKeys.get(occurrenceIso) ?? new Map<string, number>();
        keys.set(occurrenceKey, minute);
        knownKeys.set(occurrenceIso, keys);
      }
      return [{ habit, slot, startMin: minute, occurrenceIso, ledgerId, occurrenceKey, fromToday: carry ? minute : start }];
    });
  });
}
