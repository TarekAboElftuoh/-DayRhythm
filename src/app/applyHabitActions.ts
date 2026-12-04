import type { DynamicHabit, DynamicHabitStatus, HabitActionProposal, HabitExecutionResult } from '../types/dayrhythm';
import { sanitizeDynamicHabit, sanitizeHabitId } from '../firebase/sanitizeHabit';
import { dropFromOverlapPairs } from '../engines/rhythm/habitOverlap';

/** A new anchor from the assistant replaces the magnet and fixed time, which would otherwise override it. */
const dropPinnedTimeOnAnchorChange = (habit: DynamicHabit, anchor: DynamicHabit['anchor'] | undefined) =>
  anchor && anchor !== habit.anchor ? { magnet: undefined, fixedTime24: undefined } : {};

/** Applies assistant habit actions in order and reports one result per applied action. Never mutates `prev`. */
export function applyHabitActions(
  prev: DynamicHabit[],
  habitActions: HabitActionProposal[],
  todayIso: string,
  /** Reason a changed habit may not be saved (the 365-day guard), or null. */
  guard?: (before: DynamicHabit | undefined, after: DynamicHabit, habits: DynamicHabit[]) => string | null
): { next: DynamicHabit[]; results: HabitExecutionResult[]; refused: string[] } {
  let next = [...prev];
  const results: HabitExecutionResult[] = [];
  for (const act of habitActions) {
    const op = act.operation;
    const findTarget = () =>
      next.find(
        (h) => (act.habitId && h.id === act.habitId) || h.title.trim().toLowerCase() === act.title.trim().toLowerCase()
      ) ?? next.find((h) => h.title.trim().includes(act.title.trim()));

    if (op === 'remove') {
      const target = findTarget();
      if (target) {
        next = dropFromOverlapPairs(next.filter((h) => h.id !== target.id), target.id);
        results.push({ id: target.id, title: target.title, operation: 'remove', status: 'removed' });
      }
    } else if (op === 'toggle_today') {
      const target = findTarget();
      if (target) {
        const has = target.completedDates.includes(todayIso);
        const nextDates = has ? target.completedDates.filter((d) => d !== todayIso) : [...target.completedDates, todayIso].slice(-60);
        next = next.map((h) => (h.id === target.id ? { ...h, completedDates: nextDates } : h));
        results.push({ id: target.id, title: target.title, operation: 'toggle_today', status: has ? 'unchecked' : 'completed' });
      }
    } else if (op === 'pause' || op === 'activate') {
      const target = findTarget();
      const targetStatus: DynamicHabitStatus = op === 'pause' ? 'planned' : 'active';
      if (target) {
        const updated = sanitizeDynamicHabit({
          ...target,
          status: targetStatus,
          ...(act.anchor ? { anchor: act.anchor } : {}),
          ...dropPinnedTimeOnAnchorChange(target, act.anchor),
          ...(typeof act.durationMin === 'number' ? { durationMin: act.durationMin } : {}),
          ...(Array.isArray(act.daysOfWeek) ? { daysOfWeek: act.daysOfWeek } : {}),
          ...(typeof act.skipOnFasting === 'boolean' ? { skipOnFasting: act.skipOnFasting } : {}),
        });
        next = next.map((h) => (h.id === target.id ? updated : h));
        results.push({ id: updated.id, title: updated.title, operation: op, status: targetStatus });
      } else if (op === 'activate') {
        const created = sanitizeDynamicHabit({
          id: sanitizeHabitId(act.habitId || `hab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`),
          title: act.title,
          status: 'active',
          anchor: act.anchor ?? 'any-free-slot',
          durationMin: act.durationMin ?? 10,
          daysOfWeek: act.daysOfWeek,
          skipOnFasting: act.skipOnFasting,
          completedDates: [],
        });
        next = [...next, created];
        results.push({ id: created.id, title: created.title, operation: op, status: 'active' });
      }
    } else {
      const existing =
        op === 'update'
          ? findTarget()
          : next.find(
              (h) => (act.habitId && h.id === act.habitId) || h.title.trim().toLowerCase() === act.title.trim().toLowerCase()
            );
      if (existing) {
        const updated = sanitizeDynamicHabit({
          ...existing,
          title: act.title || existing.title,
          status: act.status ?? existing.status,
          anchor: act.anchor ?? existing.anchor,
          ...dropPinnedTimeOnAnchorChange(existing, act.anchor),
          durationMin: act.durationMin ?? existing.durationMin,
          daysOfWeek: act.daysOfWeek ?? existing.daysOfWeek,
          skipOnFasting: act.skipOnFasting ?? existing.skipOnFasting,
        });
        next = next.map((h) => (h.id === existing.id ? updated : h));
        results.push({ id: updated.id, title: updated.title, operation: 'update', status: updated.status });
      } else {
        const created = sanitizeDynamicHabit({
          id: sanitizeHabitId(act.habitId || `hab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`),
          title: act.title,
          status: act.status ?? 'active',
          anchor: act.anchor ?? 'any-free-slot',
          durationMin: act.durationMin ?? 10,
          daysOfWeek: act.daysOfWeek,
          skipOnFasting: act.skipOnFasting,
          completedDates: [],
        });
        next = [...next, created];
        results.push({ id: created.id, title: created.title, operation: 'add', status: created.status });
      }
    }
  }
  const refused: string[] = [];
  const allowed = results.filter((r) => {
    const before = prev.find((h) => h.id === r.id);
    const after = next.find((h) => h.id === r.id);
    const reason = after && guard?.(before, after, next);
    if (!reason) return true;
    next = before ? next.map((h) => (h.id === r.id ? before : h)) : next.filter((h) => h.id !== r.id);
    refused.push(`«${r.title}»: ${reason}`);
    return false;
  });
  return { next, results: allowed, refused };
}
