import { migrateDayTask } from '../components/dashboard/dayTaskModel';
import type { DayTask, Subtask } from '../types/rhythm/dayTask';
import type { TaskActionProposal, TaskClearField } from '../types/rhythm/integrations';
import { sanitizePrayerAnchor } from '../utils/waveOneSyncFields';
import { isRecord } from '../ai/actions/common';
import { getActiveTimeZone, getDateIsoInTimeZone } from '../engines/prayerEngine';

/** Rich DayTask fields from an AI proposal. An absent field means "leave alone"; only `clear` removes. */
const CLEARED: Record<TaskClearField, Partial<DayTask>> = {
  scheduledDate: { scheduledDate: undefined },
  scheduledTime: { scheduledTime: undefined },
  prayerAnchor: { prayerAnchor: null },
  durationMin: { durationMin: undefined },
  subtasks: { subtasks: [] },
  recurrence: { recurrence: undefined },
  allowOverlap: { allowOverlap: undefined },
};

const fail = (): never => { throw new Error('بيانات المهمة المقترحة غير صالحة'); };

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

function subtasksFrom(raw: unknown, existing: readonly Subtask[], nowMs: number): Subtask[] {
  if (!Array.isArray(raw)) return fail();
  const incoming = raw.map((item, index) => {
    if (!isRecord(item) || typeof item.title !== 'string' || !item.title.trim()) return fail();
    const title = item.title.trim();
    const old = existing.find((s) => s.id === item.id) ?? existing.find((s) => s.title === title);
    const done = typeof item.done === 'boolean' ? item.done : old?.done ?? false;
    const completedAt = done ? old?.completedAt ?? nowMs : undefined;
    return { id: old?.id ?? `s_${nowMs.toString(36)}_${index}`, title, done, ...(completedAt ? { completedAt } : {}) };
  });
  return incoming;
}

/** The model never sees existing subtasks, so a list adds or updates; only `clear` replaces. */
function mergeSubtasks(existing: readonly Subtask[], incoming: Subtask[]): Subtask[] {
  const byId = new Map(incoming.map((s) => [s.id, s]));
  const kept = existing.map((s) => byId.get(s.id) ?? s);
  return [...kept, ...incoming.filter((s) => !existing.some((old) => old.id === s.id))];
}

export function taskRichFields(action: TaskActionProposal, nowMs: number, existing?: DayTask): Partial<DayTask> {
  const out: Partial<DayTask> = {};
  for (const field of action.clear ?? []) Object.assign(out, CLEARED[field] ?? fail());
  const { priority, scheduledDate, scheduledTime, prayerAnchor, durationMin, subtasks, recurrence, allowOverlap } = action;
  if (action.dueDateIso && !isDate(action.dueDateIso)) fail();
  if (action.gridVisibility !== undefined) {
    const v = action.gridVisibility;
    out.gridVisibility = v === 'grid' ? undefined : v === 'system' || v === 'hidden' ? v : fail();
  }
  if (action.emoji !== undefined) {
    const emoji = typeof action.emoji === 'string' ? action.emoji.trim() : fail();
    out.emoji = !emoji ? undefined : emoji.length <= 32 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(emoji)
      && !/[\s\p{Letter}]/u.test(emoji) ? emoji : fail();
  }
  if (recurrence?.basis !== undefined && recurrence.basis !== 'schedule' && recurrence.basis !== 'completion') fail();
  if (priority !== undefined) out.priority = ['high', 'medium', 'low'].includes(priority) ? priority : fail();
  if (scheduledDate !== undefined) out.scheduledDate = isDate(scheduledDate) ? scheduledDate : fail();
  if (scheduledTime !== undefined) {
    out.scheduledTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(scheduledTime) ? scheduledTime : fail();
    out.prayerAnchor = null; // A live anchor would override the clock time on the timeline.
  }
  if (prayerAnchor !== undefined && prayerAnchor !== null) {
    out.prayerAnchor = sanitizePrayerAnchor(prayerAnchor) ?? fail();
    out.scheduledTime = undefined;
  }
  if (durationMin !== undefined) {
    out.durationMin = Number.isInteger(durationMin) && durationMin >= 1 && durationMin <= 1440 ? durationMin : fail();
  }
  if (subtasks !== undefined) {
    const old = existing?.subtasks ?? [];
    const incoming = subtasksFrom(subtasks, old, nowMs);
    out.subtasks = action.clear?.includes('subtasks') ? incoming : mergeSubtasks(old, incoming);
  }
  if (recurrence !== undefined) out.recurrence = migrateDayTask({ recurrence }, 'check').recurrence ?? fail();
  if (allowOverlap !== undefined) out.allowOverlap = allowOverlap === true;
  const timed = Boolean(out.scheduledTime || out.prayerAnchor);
  if (timed || out.scheduledDate) out.rolledOver = undefined; // A reschedule makes the task active again.
  // The timeline and alarms read scheduledDate, so a timed task without one would never appear.
  if (timed && !out.scheduledDate && !existing?.scheduledDate && !action.dueDateIso && !action.clear?.includes('scheduledDate')) {
    out.scheduledDate = getDateIsoInTimeZone(getActiveTimeZone(), new Date(nowMs));
  }
  return out;
}
