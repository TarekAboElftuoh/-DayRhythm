import type { DynamicHabit, DynamicHabitAnchor, HabitCadence, HabitMagnet } from '../../../types/dayrhythm';
import { magnetBackupAnchor } from '../../../engines/rhythm/habitMagnet';

/** The schedule fields the habit form edits. */
export interface HabitFormFields {
  anchor: DynamicHabitAnchor;
  magnet: HabitMagnet | null;
  durationMin: number;
  daysOfWeek: number[];
  skipOnFasting: boolean;
  cadence: HabitCadence;
  dayOfMonth: number;
  biweeklyStartIso: string;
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
    dayOfMonth: h.dayOfMonth ?? (Number(todayIso.slice(8, 10)) || 1),
    biweeklyStartIso: h.biweeklyStartIso ?? todayIso,
    fixedTime24: h.fixedTime24 ?? '',
  };
}

/** What save sends. `magnet` is always present so detaching clears it; it is never invented. */
export function buildHabitPayload(f: HabitFormFields) {
  const usesWeekdays = f.cadence === 'weekly' || f.cadence === 'biweekly';
  return {
    anchor: f.magnet ? magnetBackupAnchor(f.magnet) : f.anchor,
    magnet: f.magnet ?? undefined,
    durationMin: f.durationMin,
    daysOfWeek: usesWeekdays && f.daysOfWeek.length > 0 ? f.daysOfWeek : undefined,
    skipOnFasting: f.skipOnFasting || undefined,
    cadence: f.cadence,
    dayOfMonth: f.cadence === 'monthly' ? f.dayOfMonth : undefined,
    biweeklyStartIso: f.cadence === 'biweekly' ? f.biweeklyStartIso || undefined : undefined,
    fixedTime24: f.magnet ? undefined : f.fixedTime24 || undefined,
  };
}
