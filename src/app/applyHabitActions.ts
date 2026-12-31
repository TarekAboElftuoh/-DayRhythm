import { hasPrayerMutation } from '../ai/actions/day';
import type { DynamicHabit, DynamicHabitStatus, HabitActionProposal, HabitExecutionResult } from '../types/dayrhythm';
import { sanitizeDynamicHabit, sanitizeHabitId } from '../firebase/sanitizeHabit';
import { dropFromOverlapPairs } from '../engines/rhythm/habitOverlap';
import { normalizeHabitOffset } from '../engines/rhythm/habitPrayerOffset';
import { habitPauseOrSkipReasonAr, recordHabitCompletion } from '../engines/rhythm/habitPause';
import type { HabitPause } from '../types/rhythm/waveOne';
import { matchAssistantTarget } from '../utils/matchAssistantTarget';

/** A new anchor from the assistant replaces the magnet and fixed time, which would otherwise override it. */
const dropPinnedTimeOnAnchorChange = (habit: DynamicHabit, anchor: DynamicHabit['anchor'] | undefined) =>
  anchor && anchor !== habit.anchor ? { magnet: undefined, fixedTime24: undefined } : {};

function scheduleFields(act: HabitActionProposal, todayIso: string, old?: DynamicHabit) {
  const fields: Partial<DynamicHabit> = {};
  for (const key of ['fixedTime24', 'magnet', 'cadence', 'dayOfMonth', 'intervalDays', 'intervalStartIso',
    'biweeklyStartIso', 'lockMerge', 'reminderOnly', 'suhoorPolicy', 'upcomingLeadDays'] as const) {
    if (act[key] !== undefined) Object.assign(fields, { [key]: act[key] });
  }
  if (act.magnet) fields.fixedTime24 = undefined;
  if (act.fixedTime24) fields.magnet = undefined;
  if (act.dayOfMonth && !act.intervalDays) {
    fields.cadence = 'monthly';
    fields.intervalDays = undefined;
  }
  if (act.intervalDays) {
    fields.cadence = 'monthly';
    fields.intervalStartIso ??= old?.intervalStartIso ?? todayIso;
  }
  // Weekdays alone mean a weekly habit: a daily or every-N-days one would silently drop them.
  if (Array.isArray(act.daysOfWeek) && !fields.cadence) {
    const cadence = old?.cadence ?? 'weekly';
    if (act.daysOfWeek.length > 0 && cadence !== 'biweekly') fields.cadence = 'weekly';
    else if (act.daysOfWeek.length === 0 && cadence === 'weekly') fields.cadence = 'daily';
  }
  if (act.cadence === 'biweekly') fields.biweeklyStartIso ??= old?.biweeklyStartIso ?? todayIso;
  return fields;
}

function invalid(act: HabitActionProposal) {
  if (hasPrayerMutation(act) || typeof act.title !== 'string' || !act.title.trim() || !['add','update','pause','activate','remove','toggle_today'].includes(act.operation)) return true;
  if (act.fixedTime24 !== undefined && (act.magnet || !/^([01]\d|2[0-3]):[0-5][05]$/.test(act.fixedTime24))) return true;
  if (act.intervalDays !== undefined && (act.intervalDays < 2 || (act.cadence && act.cadence !== 'monthly'))) return true;
  if (act.magnet !== undefined && (!act.magnet || typeof act.magnet !== 'object')) return true;
  if (act.magnet) {
    const clean = sanitizeDynamicHabit({ magnet: act.magnet }).magnet;
    if (!clean || clean.untilPeriod !== act.magnet.untilPeriod) return true;
  }
  if (act.cadence !== undefined && !['daily','weekly','monthly','biweekly'].includes(act.cadence)) return true;
  if (act.suhoorPolicy !== undefined && !['allow','skip-fasting'].includes(act.suhoorPolicy)) return true;
  if ([act.lockMerge, act.reminderOnly].some(v => v !== undefined && typeof v !== 'boolean')) return true;
  if ([act.dayOfMonth, act.intervalDays, act.upcomingLeadDays, act.magnet?.offsetMin, act.magnet?.untilOffsetMin]
    .some(v => v !== undefined && !Number.isInteger(v))) return true;
  return [act.intervalStartIso, act.biweeklyStartIso].some(v => v !== undefined &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || !new Date(v).toISOString().startsWith(v)));
}

/** Applies assistant habit actions in order and reports one result per applied action. Never mutates `prev`. */
export function applyHabitActions(
  prev: DynamicHabit[],
  habitActions: HabitActionProposal[],
  todayIso: string,
  /** Reason a changed habit may not be saved (the 365-day guard), or null. */
  guard?: (before: DynamicHabit | undefined, after: DynamicHabit, habits: DynamicHabit[]) => string | null,
  /** The pause in effect today: a paused habit cannot be marked done. */
  pause?: HabitPause | null
): { next: DynamicHabit[]; results: HabitExecutionResult[]; refused: string[] } {
  let next = [...prev];
  const results: HabitExecutionResult[] = [];
  const refused: string[] = [];
  for (const raw of habitActions) {
    const act = normalizeHabitOffset(raw);
    if (!act || invalid(act)) {
      refused.push('بيانات العادة غير صالحة');
      continue;
    }
    const op = act.operation;
    const match = (id = act.habitId, partial = true) =>
      matchAssistantTarget(next, { id, title: act.title }, (h) => h.title, { partial });
    let found = match(act.habitId, op !== 'add');
    // "activate" may carry the id of a habit not saved yet; an exact title still finds the saved one.
    if (op === 'activate' && !found.target) found = match('', false);
    // "add" with a fresh id falls back to an exact title, so it does not duplicate a habit.
    if (op === 'add' && !found.target) found = match('', false);
    const creates = op === 'add' || op === 'activate' || (op === 'update' && !act.habitId);
    if (!found.target && (found.ambiguous || !creates)) {
      refused.push(found.ambiguous ? `أكثر من عادة تطابق «${act.title}»` : `لم أجد العادة «${act.title}»`);
      continue;
    }

    if (op === 'remove') {
      const target = found.target!;
      next = dropFromOverlapPairs(next.filter((h) => h.id !== target.id), target.id);
      results.push({ id: target.id, title: target.title, operation: 'remove', status: 'removed' });
    } else if (op === 'toggle_today') {
      const target = found.target!;
      const has = target.completedDates.includes(todayIso);
      const updated = recordHabitCompletion(target, todayIso, todayIso, !has, pause);
      if (updated === target) {
        refused.push(`«${target.title}»: ${habitPauseOrSkipReasonAr(target, todayIso, pause) ?? 'تعذّر تسجيلها اليوم'}`);
        continue;
      }
      next = next.map((h) => (h.id === target.id ? updated : h));
      results.push({ id: target.id, title: target.title, operation: 'toggle_today', status: has ? 'unchecked' : 'completed' });
    } else if (op === 'pause' || op === 'activate') {
      const target = found.target;
      const targetStatus: DynamicHabitStatus = op === 'pause' ? 'planned' : 'active';
      if (target) {
        const updated = sanitizeDynamicHabit({
          ...target,
          status: targetStatus,
          ...(act.anchor ? { anchor: act.anchor } : {}),
          ...dropPinnedTimeOnAnchorChange(target, act.anchor),
          ...scheduleFields(act, todayIso, target),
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
          ...scheduleFields(act, todayIso),
          completedDates: [],
        });
        next = [...next, created];
        results.push({ id: created.id, title: created.title, operation: op, status: 'active' });
      }
    } else {
      const existing = found.target;
      if (existing) {
        const updated = sanitizeDynamicHabit({
          ...existing,
          title: act.title || existing.title,
          status: act.status ?? existing.status,
          anchor: act.anchor ?? existing.anchor,
          ...dropPinnedTimeOnAnchorChange(existing, act.anchor),
          ...scheduleFields(act, todayIso, existing),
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
          ...scheduleFields(act, todayIso),
          completedDates: [],
        });
        next = [...next, created];
        results.push({ id: created.id, title: created.title, operation: 'add', status: created.status });
      }
    }
  }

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
