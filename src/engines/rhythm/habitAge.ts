import type { DynamicHabit } from '../../types/rhythm/habits';

const STAMPED_ID = /^hab_([0-9a-z]{8,9})(?:_|$)/;

/** Creation time from app-made ids (`hab_<base36 ms>_xxxx`); 0 for any other id. */
export function habitAgeMs(habit: Pick<DynamicHabit, 'id'>): number {
  const ms = parseInt(STAMPED_ID.exec(habit.id)?.[1] ?? '', 36);
  return ms > 1.5e12 && ms < 4e12 ? ms : 0;
}

/** A fresh id with the same age. An id without a date stays without one, so the habit never looks new. */
export function reissuedHabitId(oldId: string): string {
  const born = habitAgeMs({ id: oldId });
  const random = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return born ? `hab_${born.toString(36)}_${random}` : `hab_re_${Date.now().toString(36)}_${random}`;
}
