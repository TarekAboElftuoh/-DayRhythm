/** Applies another device's habit list, merging day progress instead of replacing it. */
import type React from 'react';
import { sanitizeDynamicHabit } from '../firebase/habitSanitizers';
import {
  filterDeletedHabits, isStaleHabitList, loadHabitsUpdatedAt, mergeDeletedHabitIds, storeHabitsUpdatedAt,
} from '../utils/deletedHabits';
import { mergeHabitLists } from '../utils/habitMerge';
import type { DynamicHabit } from '../types/dayrhythm';

export const HABITS_MERGED_EVENT = 'dayrhythm:habits-merged';

/** Asks the sync writer to send the merged list back. Never stamps "now": a re-applied cache is not an edit. */
export function announceMergedHabits(remoteUpdatedAt: number): void {
  storeHabitsUpdatedAt(Math.max(loadHabitsUpdatedAt(), remoteUpdatedAt + 1));
  if (typeof window !== 'undefined') window.dispatchEvent?.(new Event(HABITS_MERGED_EVENT));
}

export interface ApplyRemoteHabitsCtx {
  habitsRef: React.MutableRefObject<DynamicHabit[]>;
  lastSyncedHabitsSigRef: React.MutableRefObject<string>;
  setHabits: React.Dispatch<React.SetStateAction<DynamicHabit[]>>;
  HABITS_STORAGE_KEY: string;
}

export function applyRemoteHabits(remote: object, ctx: ApplyRemoteHabitsCtx): void {
  const meta = remote as { habits?: DynamicHabit[]; deletedHabitIds?: string[]; habitsUpdatedAt?: number };
  const deleted = mergeDeletedHabitIds(meta.deletedHabitIds);
  const local = ctx.habitsRef.current;
  const remoteAt = typeof meta.habitsUpdatedAt === 'number' ? meta.habitsUpdatedAt : 0;
  const localAt = loadHabitsUpdatedAt();
  let next: DynamicHabit[];
  let unseen = false;
  /** Stored only once the list it describes is on disk. */
  let stamp: unknown;
  if (Array.isArray(meta.habits) && localAt > 0 && remoteAt > 0) {
    // Sanitized on its own: inheriting this device's days would hide what the sender has not seen.
    const incoming = meta.habits.map((habit) => sanitizeDynamicHabit(habit));
    ({ next, unseen } = mergeHabitLists(local, incoming, remoteAt >= localAt, deleted));
    if (remoteAt >= localAt) stamp = remoteAt;
  } else {
    const fresh = Array.isArray(meta.habits) && !isStaleHabitList(meta.habitsUpdatedAt) ? meta.habits : null;
    if (fresh) stamp = meta.habitsUpdatedAt;
    // A stale or missing list still has to honour deletions made elsewhere.
    if (!fresh && deleted.length === 0) return;
    next = filterDeletedHabits(
      fresh ? fresh.map((habit) => sanitizeDynamicHabit(habit, local.find((h) => h.id === habit.id))) : local,
      deleted
    );
  }
  const sig = JSON.stringify(next);
  if (sig !== JSON.stringify(local)) {
    ctx.lastSyncedHabitsSigRef.current = sig;
    ctx.habitsRef.current = next;
    ctx.setHabits(next);
    try {
      localStorage.setItem(ctx.HABITS_STORAGE_KEY, sig);
      storeHabitsUpdatedAt(stamp);
    } catch { /* ignore */ }
  } else storeHabitsUpdatedAt(stamp);
  if (unseen) announceMergedHabits(remoteAt);
}
