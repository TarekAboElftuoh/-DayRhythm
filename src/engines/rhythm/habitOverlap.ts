/**
 * Permitted habit-on-habit overlap. The permission is a symmetric pair stored on both habits; at most two
 * habits ever share a minute. Prayer and sleep are not habits, so no permission can reach them.
 */
import type { DynamicHabit } from '../../types/dayrhythm';

type Pair = Pick<DynamicHabit, 'id' | 'allowOverlapWith'>;

/** Sent by the overlap buttons; the habit handlers write it. */
export const HABIT_OVERLAP_EVENT = 'dayrhythm:habit-overlap';
export interface HabitOverlapDetail {
  habitId: string;
  otherId: string;
  allow: boolean;
}
/** Opens the full habit form from a sheet far from it. */
export const HABIT_EDIT_EVENT = 'dayrhythm:habit-edit';

export const canOverlap = (a: Pair, b: Pair): boolean =>
  Boolean(a.allowOverlapWith?.includes(b.id) && b.allowOverlapWith?.includes(a.id));

export interface TakenHabitSlot<H extends Pair = Pair> {
  habit: H;
  startMin: number;
  endMin: number;
}

/**
 * The habit that bars `habit` from [startMin, endMin), or null. `askable` = allowing the pair would help;
 * false when two habits already share a minute there (a third is always barred).
 */
export function findHabitClash<T extends TakenHabitSlot>(
  habit: Pair, startMin: number, endMin: number, taken: readonly T[]
): { other: T; askable: boolean } | null {
  const hits = taken.filter((t) => startMin < t.endMin && endMin > t.startMin);
  // Two already share a minute there: no permission lets a third in, so nothing to ask.
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      const from = Math.max(startMin, hits[i].startMin, hits[j].startMin);
      if (from < Math.min(endMin, hits[i].endMin, hits[j].endMin)) return { other: hits[i], askable: false };
    }
  }
  const barred = hits.find((t) => !canOverlap(habit, t.habit));
  return barred ? { other: barred, askable: true } : null;
}

export const habitClashReasonAr = (title: string, askable = true): string =>
  `يتداخل مع «${title}»${askable ? '' : ' (الحد عادتان معاً)'}`;

const withPair = <H extends Pair>(habit: H, id: string, allow: boolean): H => {
  const rest = (habit.allowOverlapWith ?? []).filter((x) => x !== id);
  const next = allow ? [...rest, id] : rest;
  return { ...habit, allowOverlapWith: next.length > 0 ? next : undefined };
};

/** Allows or revokes the pair on both habits at once. */
export function setOverlapPair<H extends Pair>(habits: H[], aId: string, bId: string, allow: boolean): H[] {
  if (aId === bId || (allow && !(habits.some((h) => h.id === aId) && habits.some((h) => h.id === bId)))) return habits;
  return habits.map((h) => (h.id === aId ? withPair(h, bId, allow) : h.id === bId ? withPair(h, aId, allow) : h));
}

/** After a delete: no habit keeps the removed id. */
export const dropFromOverlapPairs = <H extends Pair>(habits: H[], deletedId: string): H[] =>
  habits.map((h) => (h.allowOverlapWith?.includes(deletedId) ? withPair(h, deletedId, false) : h));
