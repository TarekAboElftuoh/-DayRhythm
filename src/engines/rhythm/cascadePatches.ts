/** Turns a cascade plan into DayTask patches. */
import type { DayTask } from '../../types/rhythm/dayTask';
import { formatMinutes24h } from '../prayer/formatting';
import type { CascadeReplanPlan } from './cascadeReplan';
import type { DayTaskSchedulePatch } from './dayTaskTimeline';

export interface CascadeTaskPatch<C = DayTaskSchedulePatch> { readonly id: string; readonly changes: C }

/** Builds atomic DayTask schedule patches for applying a cascade replan plan. */
export function buildCascadeTaskPatches(
  plan: CascadeReplanPlan,
  opts: { todayIso: string; tomorrowIso?: string; overflowToTomorrow?: boolean },
): CascadeTaskPatch[] {
  const out: CascadeTaskPatch[] = [];
  for (const m of plan.moves) {
    if (m.item.dayTaskId) out.push({ id: m.item.dayTaskId, changes: { scheduledDate: opts.todayIso, scheduledTime: formatMinutes24h(m.nextStartMin), rolledOver: undefined } });
  }
  for (const o of plan.overflow) {
    if (!o.item.dayTaskId) continue;
    const scheduledDate = opts.overflowToTomorrow && opts.tomorrowIso ? opts.tomorrowIso : opts.todayIso;
    out.push({ id: o.item.dayTaskId, changes: { scheduledDate, scheduledTime: undefined, rolledOver: undefined } });
  }
  return out;
}

/** Pure helper applying a cascade patch list to a DayTask array (used for deterministic undo verification). */
export function applyCascadeTaskPatches(tasks: readonly DayTask[], patches: readonly CascadeTaskPatch<Partial<DayTask>>[]): DayTask[] {
  if (patches.length === 0) return [...tasks];
  const byId = new Map(patches.map((p) => [p.id, p.changes] as const));
  return tasks.map((t) => { const ch = byId.get(t.id); return ch ? { ...t, ...ch } : t; });
}
