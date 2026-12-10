import type { DayTask } from '../../types/rhythm/dayTask';
import type { TaskFilters, TaskLens, UpcomingGroup } from './taskTypes';

/** Pure Task Lenses, Filters, Overdue, Upcoming Grouping & Triage selectors. */

const AR_WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
const MS_PER_DAY = 86_400_000;

const parseIsoUtc = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

const diffDaysUtc = (fromIso: string, toIso: string): number =>
  Math.round((parseIsoUtc(toIso).getTime() - parseIsoUtc(fromIso).getTime()) / MS_PER_DAY);

const formatShortDateAr = (dt: Date): string =>
  new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(dt);

/** Select live tasks belonging to a lens. */
export function selectLens(tasks: readonly DayTask[], lens: TaskLens, todayIso: string): DayTask[] {
  const live = tasks.filter((t) => !t.deleted);
  if (lens === 'all') return live;
  if (lens === 'inbox') return live.filter((t) => !t.scheduledDate);
  if (lens === 'upcoming') return live.filter((t) => Boolean(t.scheduledDate && t.scheduledDate > todayIso));
  return live.filter(
    (t) => Boolean(t.scheduledDate && t.scheduledDate <= todayIso && (!t.completed || t.scheduledDate === todayIso)),
  );
}

/** Case-folded search across title, notes & subtask titles, plus priority/list/completed filters. */
export function applyTaskFilters(tasks: readonly DayTask[], filters: TaskFilters): DayTask[] {
  const q = filters.query.trim().toLowerCase();
  return tasks.filter((t) => {
    if (filters.hideCompleted && t.completed) return false;
    if (filters.priority !== null && t.priority !== filters.priority) return false;
    if (filters.listId !== null && t.listId !== filters.listId) return false;
    if (!q) return true;
    if (t.title.toLowerCase().includes(q)) return true;
    if (t.notes?.toLowerCase().includes(q)) return true;
    return t.subtasks.some((s) => s.title.toLowerCase().includes(q));
  });
}

function upcomingLabelAr(dateIso: string, todayIso: string, tomorrowIso: string): string {
  if (dateIso === tomorrowIso) return 'بكرة';
  const dt = parseIsoUtc(dateIso);
  const diff = diffDaysUtc(todayIso, dateIso);
  if (diff > 1 && diff <= 7) return AR_WEEKDAYS[dt.getUTCDay()] ?? formatShortDateAr(dt);
  return formatShortDateAr(dt);
}

/** Group upcoming tasks chronologically with Arabic labels ("بكرة", weekday for next 6 days, then short date). */
export function groupUpcoming(tasks: readonly DayTask[], todayIso: string, tomorrowIso: string): UpcomingGroup[] {
  const byDate = new Map<string, DayTask[]>();
  for (const t of tasks) {
    if (t.deleted || !t.scheduledDate || t.scheduledDate <= todayIso) continue;
    const bucket = byDate.get(t.scheduledDate);
    if (bucket) bucket.push(t);
    else byDate.set(t.scheduledDate, [t]);
  }
  return Array.from(byDate.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([dateIso, groupTasks]) => ({
      dateIso,
      labelAr: upcomingLabelAr(dateIso, todayIso, tomorrowIso),
      tasks: groupTasks,
    }));
}

/** Days overdue from preserved `dueDate` when incomplete; 0 otherwise. */
export function overdueDays(task: DayTask, todayIso: string): number {
  if (task.deleted || task.completed || !task.dueDate || task.dueDate >= todayIso) return 0;
  return Math.max(0, diffDaysUtc(task.dueDate, todayIso));
}

/** Live, incomplete tasks that rolled over from an earlier day. */
export const selectTriage = (tasks: readonly DayTask[]): DayTask[] =>
  tasks.filter((t) => !t.deleted && !t.completed && t.rolledOver === true);
