/**
 * Habit-on-habit merging: habits share time by default, at most MAX_MERGED_HABITS on any minute.
 * `lockMerge` makes a habit exclusive in both directions. Prayer and sleep are not habits.
 */
import type { DynamicHabit } from '../../types/dayrhythm';
import type { LockedInterval } from './timelineTypes';

export const MAX_MERGED_HABITS = 3;

type Mergeable = Pick<DynamicHabit, 'id' | 'lockMerge'>;

/** Opens the full habit form from a sheet far from it. */
export const HABIT_EDIT_EVENT = 'dayrhythm:habit-edit';

export const canOverlap = (a: Mergeable, b: Mergeable): boolean => !a.lockMerge && !b.lockMerge;

interface Span {
  startMin: number;
  endMin: number;
}

/** The stretches where at least `depth` of `spans` run together. */
export function crowdedSpans(spans: readonly Span[], depth: number): Span[] {
  const edges = [...new Set(spans.flatMap((s) => [s.startMin, s.endMin]))].sort((a, b) => a - b);
  const out: Span[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const startMin = edges[i];
    const endMin = edges[i + 1];
    if (spans.filter((s) => s.startMin <= startMin && s.endMin >= endMin).length >= depth) out.push({ startMin, endMin });
  }
  return out;
}

export interface TakenHabitSlot<H extends Mergeable = Mergeable> {
  habit: H;
  startMin: number;
  endMin: number;
}

/**
 * The habit that bars `habit` from [startMin, endMin), or null. `full` = barred by the cap
 * (MAX_MERGED_HABITS already share a minute there), not by a lock.
 */
export function findHabitClash<T extends TakenHabitSlot>(
  habit: Mergeable, startMin: number, endMin: number, taken: readonly T[]
): { other: T; full: boolean } | null {
  const hits = taken.filter((t) => startMin < t.endMin && endMin > t.startMin);
  const locked = hits.find((t) => !canOverlap(habit, t.habit));
  if (locked) return { other: locked, full: false };
  const crowd = crowdedSpans(hits, MAX_MERGED_HABITS).find((s) => startMin < s.endMin && endMin > s.startMin);
  if (!crowd) return null;
  return { other: hits.find((t) => t.startMin <= crowd.startMin && t.endMin >= crowd.endMin)!, full: true };
}

export const habitClashReasonAr = (title: string, full: boolean): string =>
  `يتداخل مع «${title}» ${full ? `(الحد ${MAX_MERGED_HABITS} عادات معاً)` : '(لا يسمح بالتداخل)'}`;

export function barredHabitIntervals(
  habit: Mergeable, taken: readonly TakenHabitSlot<{ id: string; title: string; lockMerge?: boolean }>[]
): LockedInterval[] {
  const barred: LockedInterval[] = [];
  for (const { habit: other, startMin, endMin } of taken) {
    if (!canOverlap(habit, other)) barred.push({ kind: 'habit', startMin, endMin, reasonAr: habitClashReasonAr(other.title, false) });
  }
  for (const span of crowdedSpans(taken, MAX_MERGED_HABITS)) {
    const covering = taken.find((t) => t.startMin <= span.startMin && t.endMin >= span.endMin)!;
    barred.push({ kind: 'habit', ...span, reasonAr: habitClashReasonAr(covering.habit.title, true) });
  }
  return barred;
}

/** After a delete: no habit keeps the removed id in its legacy `allowOverlapWith` list. */
export const dropFromOverlapPairs = <H extends Pick<DynamicHabit, 'allowOverlapWith'>>(habits: H[], deletedId: string): H[] =>
  habits.map((h) => {
    if (!h.allowOverlapWith?.includes(deletedId)) return h;
    const rest = h.allowOverlapWith.filter((x) => x !== deletedId);
    return { ...h, allowOverlapWith: rest.length > 0 ? rest : undefined };
  });
