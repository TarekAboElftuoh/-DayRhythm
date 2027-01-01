import type React from 'react';
import type {
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitDailyOverride,
  DynamicHabitStatus,
  HabitScheduleFields,
} from '../types/rhythm/habits';
import type { HabitDayAction } from '../engines/rhythm/habitPause';
import { sanitizeDynamicHabit, sanitizeHabitId } from '../firebase/habitSanitizers';
import { HABITS_STORAGE_KEY } from '../utils/appHelpers/storage';
import { refineSavedEmoji } from '../services/gemini/eventEmoji';
import { splitLeadingEmoji } from '../services/api/blockDisplay';
import { overridesAfterSave } from '../engines/rhythm/habitMovePatch';
import { sendEntityDiff } from '../services/spircClient';
import { addDeletedHabitIds, bumpHabitsUpdatedAt, clearDeletedHabitIds } from '../utils/deletedHabits';

export type HabitCreateInput = {
  title: string;
  status: DynamicHabitStatus;
  anchor: DynamicHabitAnchor;
  durationMin: number;
  daysOfWeek?: number[];
  skipOnFasting?: boolean;
} & HabitScheduleFields;

export type HabitUpdatePatch = {
  title: string;
  status: DynamicHabitStatus;
  anchor: DynamicHabitAnchor;
  durationMin: number;
  daysOfWeek?: number[];
  skipOnFasting?: boolean;
  dailyOverrides?: Record<string, DynamicHabitDailyOverride>;
  completedDates?: string[];
} & HabitScheduleFields & { habitDayAction?: HabitDayAction };

export function createSanitizedHabit(input: HabitCreateInput): DynamicHabit {
  return sanitizeDynamicHabit({
    id: sanitizeHabitId(`hab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`),
    cadence: input.cadence,
    upcomingLeadDays: input.upcomingLeadDays,
    dayOfMonth: input.dayOfMonth,
    intervalDays: input.intervalDays,
    intervalStartIso: input.intervalStartIso,
    biweeklyStartIso: input.biweeklyStartIso,
    biweeklyWeekStart: input.cadence === 'biweekly' ? (input.biweeklyWeekStart ?? 6) : undefined,
    fixedTime24: input.fixedTime24,
    magnet: input.magnet,
    reminderOnly: input.reminderOnly,
    lockMerge: input.lockMerge,
    suhoorPolicy: input.suhoorPolicy,
    title: input.title,
    status: input.status,
    anchor: input.anchor,
    durationMin: input.durationMin,
    daysOfWeek: input.daysOfWeek,
    skipOnFasting: input.skipOnFasting,
    completedDates: [],
  });
}

export function buildPatchedHabit(
  prevHabit: DynamicHabit,
  patch: HabitUpdatePatch,
  todayIso: string
): DynamicHabit {
  return sanitizeDynamicHabit({
    ...prevHabit,
    ...('upcomingLeadDays' in patch ? { upcomingLeadDays: patch.upcomingLeadDays } : {}),
    // Schedule fields only change when the form sends them (drag moves omit them).
    ...('cadence' in patch ? { cadence: patch.cadence, dayOfMonth: patch.dayOfMonth, intervalDays: patch.intervalDays, intervalStartIso: patch.intervalStartIso, biweeklyStartIso: patch.biweeklyStartIso, biweeklyWeekStart: patch.biweeklyWeekStart } : {}),
    ...('fixedTime24' in patch ? { fixedTime24: patch.fixedTime24 } : {}),
    ...('magnet' in patch ? { magnet: patch.magnet } : {}),
    ...('reminderOnly' in patch ? { reminderOnly: patch.reminderOnly } : {}),
    ...('lockMerge' in patch ? { lockMerge: patch.lockMerge } : {}),
    ...('suhoorPolicy' in patch ? { suhoorPolicy: patch.suhoorPolicy } : {}),
    ...(patch.completedDates ? { completedDates: patch.completedDates } : {}),
    title: patch.title,
    status: patch.status,
    anchor: patch.anchor,
    durationMin: patch.durationMin,
    daysOfWeek: patch.daysOfWeek,
    skipOnFasting: patch.skipOnFasting,
    dailyOverrides: overridesAfterSave(prevHabit, patch, todayIso),
  });
}

export function syncHabitStorageAndDiff(
  before: DynamicHabit[],
  next: DynamicHabit[],
  lastServerFieldsRef?: React.MutableRefObject<Record<string, string>>
): void {
  const beforeIds = new Set(before.map((h) => h.id));
  const nextIds = new Set(next.map((h) => h.id));
  addDeletedHabitIds([...beforeIds].filter((id) => !nextIds.has(id)));
  clearDeletedHabitIds([...nextIds].filter((id) => !beforeIds.has(id)));
  bumpHabitsUpdatedAt();
  try { localStorage.setItem(HABITS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  // Record our write before the server can echo it back.
  if (lastServerFieldsRef) {
    try { lastServerFieldsRef.current = { ...lastServerFieldsRef.current, habits: JSON.stringify(next) }; } catch { /* ignore */ }
  }
  sendEntityDiff('habit', before, next, (h) => h.id);
}

export function scheduleHabitEmojiRefine(
  habitId: string,
  savedTitle: string,
  persistHabitsNext: (updater: (prev: DynamicHabit[]) => DynamicHabit[]) => void
): void {
  const { emoji, cleanTitle } = splitLeadingEmoji(savedTitle, '');
  void refineSavedEmoji(cleanTitle, emoji, (nextEmoji) =>
    persistHabitsNext((prev) =>
      prev.map((h) => (h.id === habitId && h.title === savedTitle ? { ...h, title: `${nextEmoji} ${cleanTitle}` } : h))
    )
  );
}
