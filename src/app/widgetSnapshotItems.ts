import type { TimedDayTask } from '../engines/rhythm/dayTaskTimeline';
import type { DayTask, ResolvedHabitPlacement, ScheduleBlock, TaskPriority } from '../types/dayrhythm';
import { formatMinutes12h, formatTime24To12h } from '../engines/prayerEngine';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import { HABIT_PAUSE_LABELS, habitWidgetState } from '../engines/rhythm/habitPause';
import type { HabitPause } from '../types/rhythm/waveOne';
import type { WidgetHydrationSummary, WidgetNextDoseSummary } from '../types/rhythm/waveTwo';
import { resolveBlockDisplayInfo, splitLeadingEmoji } from '../services/api/blockDisplay';
import { emojiKeyFor } from '../utils/fluentEmojiResolver';
import type { WidgetHabitItem, WidgetTaskItem, WidgetTimelineItem } from './widgetSnapshotBuilder';

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

export function parseHhMm(hhmm?: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export function withEmojiKey(emoji?: string): { emojiKey: string } | Record<string, never> {
  const key = emojiKeyFor(emoji);
  return key ? { emojiKey: key } : {};
}

export function buildWidgetTasks(tasks: readonly DayTask[], todayIso: string): WidgetTaskItem[] {
  return tasks
    .filter((t) => !t.deleted)
    .map((t) => {
      const subtasks = (t.subtasks ?? []).map((s) => ({ id: s.id, title: s.title, done: Boolean(s.done) }));
      const isToday = t.scheduledDate === todayIso || t.dueDate === todayIso;
      return {
        id: t.id, title: t.title, ...(t.emoji ? { emoji: t.emoji, ...withEmojiKey(t.emoji) } : {}),
        completed: Boolean(t.completed), priority: t.priority, listId: t.listId, isToday,
        ...(t.dueDate ? { dueDate: t.dueDate } : {}),
        ...(t.scheduledDate ? { scheduledDate: t.scheduledDate } : {}),
        ...(t.scheduledTime ? { scheduledTime: t.scheduledTime, time12h: formatTime24To12h(t.scheduledTime, 'ar') } : {}),
        ...(typeof t.durationMin === 'number' ? { durationMin: t.durationMin } : {}),
        subtasks, doneSubtasks: subtasks.filter((s) => s.done).length, totalSubtasks: subtasks.length,
      };
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.isToday !== b.isToday) return a.isToday ? -1 : 1;
      if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority]) return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      const aMin = parseHhMm(a.scheduledTime) ?? 9999;
      const bMin = parseHhMm(b.scheduledTime) ?? 9999;
      return aMin !== bMin ? aMin - bMin : a.id.localeCompare(b.id);
    });
}

export function buildWidgetHabits(
  resolvedHabits: readonly ResolvedHabitPlacement[], todayIso: string, pause?: HabitPause, fasting = false,
): WidgetHabitItem[] {
  return resolvedHabits
    .flatMap((r) => {
      const state = habitWidgetState(r.habit, todayIso, r.dueToday, r.completedToday, pause, fasting);
      if (!state) return [];
      const { emoji, cleanTitle } = splitLeadingEmoji(r.habit.title, '🌿');
      const neutral = state === 'paused' || state === 'skipped';
      const startMin = neutral ? null : r.slot?.startMin ?? null;
      const labelAr = state === 'paused' && pause ? `متوقفة مؤقتاً · ${HABIT_PAUSE_LABELS[pause.kind]}`
        : state === 'skipped' ? 'تم تخطي اليوم' : r.labelAr;
      return [{
        id: r.habit.id, title: cleanTitle || r.habit.title, emoji, ...withEmojiKey(emoji),
        completed: state === 'done', state,
        ...(state === 'paused' && pause ? { pauseKind: pause.kind } : {}),
        startMin, time12h: startMin !== null ? formatMinutes12h(startMin, 'ar') : (labelAr ?? ''),
        durationMin: r.habit.durationMin, ...(labelAr ? { labelAr } : {}),
      }];
    })
    .sort((a, b) => (a.startMin ?? 9999) - (b.startMin ?? 9999) || a.title.localeCompare(b.title));
}

export function buildWidgetTimeline(params: {
  liveBlocks: readonly ScheduleBlock[];
  resolvedHabits: readonly ResolvedHabitPlacement[];
  tasks: readonly DayTask[];
  timedTasks?: readonly TimedDayTask[];
  todayIso: string;
  timeZone: string;
  nowMs: number;
  sleepEpochMs: number;
  neutralHabitIds?: ReadonlySet<string>;
}): WidgetTimelineItem[] {
  const { liveBlocks, resolvedHabits, tasks, todayIso, timeZone, nowMs, sleepEpochMs } = params;
  const seenHabitIds = new Set<string>();
  const timeline: WidgetTimelineItem[] = [];
  const pushItem = (item: Omit<WidgetTimelineItem, 'isNow' | 'emojiKey'>) => {
    if (item.startEpochMs >= sleepEpochMs) return;
    const boundedEnd = Math.min(item.endEpochMs, sleepEpochMs);
    if (!(boundedEnd > nowMs || (boundedEnd === item.startEpochMs && item.startEpochMs >= nowMs))) return;
    timeline.push({
      ...item, ...withEmojiKey(item.emoji), endEpochMs: boundedEnd,
      isNow: item.startEpochMs <= nowMs && (boundedEnd > nowMs || item.startEpochMs === nowMs),
    });
  };

  for (const b of liveBlocks) {
    if (b.deleted || b.isAllDay || (b.dateIso && b.dateIso !== todayIso)) continue;
    if (b.id.startsWith('habit_') && params.neutralHabitIds?.has(b.id.slice(6))) continue;
    if (b.id.startsWith('habit_')) seenHabitIds.add(b.id.slice(6));
    const display = resolveBlockDisplayInfo(b);
    const kind = b.source === 'prayer' ? 'prayer' : b.source === 'creative' ? 'creative' : b.id.startsWith('habit_') ? 'habit' : 'event';
    pushItem({
      id: b.id, kind, title: display.title || b.categoryAr, emoji: display.emojiOnly || '📅',
      startMin: b.startMin, durationMin: Math.max(0, b.durationMin),
      startEpochMs: zonedMinuteToEpochMs(todayIso, b.startMin, timeZone),
      endEpochMs: zonedMinuteToEpochMs(todayIso, b.startMin + Math.max(0, b.durationMin), timeZone),
      time12h: formatMinutes12h(b.startMin, 'ar'), completed: Boolean(b.completed),
    });
  }

  for (const r of resolvedHabits) {
    if (!r.dueToday || r.habit.status !== 'active' || !r.slot || seenHabitIds.has(r.habit.id) || params.neutralHabitIds?.has(r.habit.id)) continue;
    const { emoji, cleanTitle } = splitLeadingEmoji(r.habit.title, '🌿');
    pushItem({
      id: `habit_${r.habit.id}`, kind: 'habit', title: cleanTitle || r.habit.title, emoji,
      startMin: r.slot.startMin, durationMin: Math.max(0, r.slot.endMin - r.slot.startMin),
      startEpochMs: zonedMinuteToEpochMs(todayIso, r.slot.startMin, timeZone),
      endEpochMs: zonedMinuteToEpochMs(todayIso, r.slot.endMin, timeZone),
      time12h: formatMinutes12h(r.slot.startMin, 'ar'),
      completed: r.completedToday || r.habit.completedDates.includes(todayIso),
    });
  }

  const timed = params.timedTasks ?? tasks.flatMap((t) => {
    const startMin = t.deleted || t.scheduledDate !== todayIso ? null : parseHhMm(t.scheduledTime);
    return startMin === null ? [] : [{ ...t, startMin }];
  });
  for (const { startMin, ...t } of timed) {
    if (t.gridVisibility === 'hidden') continue;
    const durationMin = Math.max(0, t.durationMin ?? 0);
    pushItem({
      id: `task_${t.id}`, kind: 'task', title: t.title, emoji: t.emoji || '☑️', startMin, durationMin,
      startEpochMs: zonedMinuteToEpochMs(todayIso, startMin, timeZone),
      endEpochMs: zonedMinuteToEpochMs(todayIso, startMin + durationMin, timeZone),
      time12h: formatMinutes12h(startMin, 'ar'), completed: Boolean(t.completed),
    });
  }

  return timeline.sort((a, b) => a.startEpochMs - b.startEpochMs || a.endEpochMs - b.endEpochMs || a.id.localeCompare(b.id));
}

export type WidgetNextDoseInput = Partial<WidgetNextDoseSummary> & {
  medicationId: string;
  name: string;
  doseTime24: string;
};

export function buildWidgetHydration(
  hydration: { count: number; goal: number; dateIso?: string } | null | undefined,
  todayIso: string,
): WidgetHydrationSummary {
  return {
    count: Math.max(0, Math.round(hydration?.count ?? 0)),
    goal: Math.max(1, Math.round(hydration?.goal ?? 8)),
    dateIso: hydration?.dateIso || todayIso,
  };
}

export function buildWidgetNextDose(
  dose: WidgetNextDoseInput | null | undefined,
  todayIso: string,
): WidgetNextDoseSummary | null {
  if (!dose?.medicationId || !dose.name || !dose.doseTime24) return null;
  const min = parseHhMm(dose.doseTime24);
  const taken = Boolean(dose.taken);
  return {
    medicationId: dose.medicationId,
    name: dose.name,
    doseTime24: dose.doseTime24,
    ...(dose.dateIso ? { dateIso: dose.dateIso } : {}),
    time12h: dose.time12h || formatTime24To12h(dose.doseTime24, 'ar'),
    occurrenceKey: dose.occurrenceKey || `med_${dose.medicationId}_${todayIso}_${min ?? 0}`,
    earliestSafeDoseAtMs: typeof dose.earliestSafeDoseAtMs === 'number' && Number.isFinite(dose.earliestSafeDoseAtMs)
      ? dose.earliestSafeDoseAtMs
      : null,
    remainingDoses: Math.max(0, Math.round(dose.remainingDoses ?? (taken ? 0 : 1))),
    taken,
    canUndo: Boolean(dose.canUndo ?? taken),
  };
}
