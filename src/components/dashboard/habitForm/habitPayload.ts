import type { DynamicHabit, DynamicHabitAnchor, HabitCadence, HabitMagnet, HabitScheduleFields } from '../../../types/dayrhythm';
import { HABIT_DURATION_MAX } from '../../../engines/rhythm/habitLimits';
import { magnetBackupAnchor } from '../../../engines/rhythm/habitMagnet';

type ConstraintFields = Pick<HabitScheduleFields, 'reminderOnly' | 'lockMerge' | 'suhoorPolicy'>;

/** Only the constraint fields that are set, so a save never clears what the form does not edit. */
const constraintsOf = ({ reminderOnly, lockMerge, suhoorPolicy }: ConstraintFields): ConstraintFields => ({
  ...(reminderOnly ? { reminderOnly } : {}),
  ...(lockMerge ? { lockMerge } : {}),
  ...(suhoorPolicy ? { suhoorPolicy } : {}),
});

/** The schedule fields the habit form edits. */
export interface HabitFormFields extends ConstraintFields {
  anchor: DynamicHabitAnchor;
  magnet: HabitMagnet | null;
  durationMin: number;
  /** Today's gap of a range habit; saved as the duration for app versions without ranges. */
  rangeMin?: number;
  daysOfWeek: number[];
  skipOnFasting: boolean;
  cadence: HabitCadence;
  upcomingLeadDays?: number;
  dayOfMonth: number;
  /** monthly: 0 = still on its day of the month. */
  intervalDays: number;
  intervalStartIso: string;
  biweeklyStartIso: string;
  biweeklyWeekStart?: 0 | 6;
  /** '' = not a fixed time. */
  fixedTime24: string;
}

export function formFieldsFromHabit(h: DynamicHabit, todayIso: string): HabitFormFields {
  return {
    anchor: h.anchor,
    magnet: h.magnet ?? null,
    durationMin: h.durationMin || 30,
    daysOfWeek: Array.isArray(h.daysOfWeek) ? h.daysOfWeek : [],
    skipOnFasting: Boolean(h.skipOnFasting),
    cadence: h.cadence ?? (h.daysOfWeek && h.daysOfWeek.length > 0 ? 'weekly' : 'daily'),
    upcomingLeadDays: h.upcomingLeadDays,
    dayOfMonth: h.dayOfMonth ?? (Number(todayIso.slice(8, 10)) || 1),
    biweeklyStartIso: h.biweeklyStartIso ?? todayIso,
    biweeklyWeekStart: h.cadence === 'biweekly' ? h.biweeklyWeekStart : 6,
    intervalDays: h.intervalDays ?? (h.cadence === 'monthly' ? 0 : 30),
    intervalStartIso: h.intervalStartIso ?? todayIso,
    fixedTime24: h.fixedTime24 ?? '',
    ...constraintsOf(h),
  };
}

/** What save sends. `magnet` is always present so detaching clears it; it is never invented. */
export function buildHabitPayload(f: HabitFormFields) {
  const usesWeekdays = f.cadence === 'weekly' || f.cadence === 'biweekly';
  return {
    anchor: f.magnet ? magnetBackupAnchor(f.magnet) : f.anchor,
    magnet: f.magnet ?? undefined,
    durationMin: f.rangeMin ? Math.min(HABIT_DURATION_MAX, f.rangeMin) : f.durationMin,
    daysOfWeek: usesWeekdays && f.daysOfWeek.length > 0 ? f.daysOfWeek : undefined,
    skipOnFasting: f.skipOnFasting || undefined,
    cadence: f.cadence,
    upcomingLeadDays: f.cadence === 'daily' ? undefined : f.upcomingLeadDays,
    dayOfMonth: f.cadence === 'monthly' ? f.dayOfMonth : undefined,
    intervalDays: f.cadence === 'monthly' && f.intervalDays > 0 ? f.intervalDays : undefined,
    intervalStartIso: f.cadence === 'monthly' && f.intervalDays > 0 ? f.intervalStartIso : undefined,
    biweeklyStartIso: f.cadence === 'biweekly' ? f.biweeklyStartIso || undefined : undefined,
    biweeklyWeekStart: f.cadence === 'biweekly' ? (f.biweeklyWeekStart ?? 6) : undefined,
    fixedTime24: f.magnet ? undefined : f.fixedTime24 || undefined,
    ...constraintsOf(f),
    // Always sent when the form knows it, so turning "تذكير فقط" off is saved.
    ...(f.reminderOnly === undefined ? {} : { reminderOnly: f.reminderOnly }),
    ...(f.lockMerge === undefined ? {} : { lockMerge: f.lockMerge }),
  };
}
