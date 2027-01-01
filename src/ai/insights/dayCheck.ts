import type { GeminiDayState } from '../localReadState';
import type {
  DayTask, FreeWindow, GoogleCalendarEventItem, LifeProfile, MedicationItem, ResolvedHabitPlacement,
  TravelState,
} from '../../types/dayrhythm';
import type { TaskRolloverMode } from '../../types/rhythm/dayTask';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone, parseIsoToTimeZoneInfo } from '../../engines/prayerEngine';
import { weekdayOfIso } from '../../engines/prayer/prayerWindows';
import { selectTimedDayTasksOn } from '../../engines/rhythm/dayTaskTimeline';
import { POINT_TASK_SPAN_MIN } from '../../engines/rhythm/dayTaskPlacement';
import { computeFreeWindows, getFreeWindowPeriodLabelAr } from '../../engines/rhythm/freeWindows';
import { isAllDayLike } from '../../engines/rhythm/eventOnDate';
import { realCourseEnd } from '../../engines/rhythm/medDayContext';
import { filterOutLegacyMedicationEvents } from '../../engines/rhythm/medicationCalendarFilter';
import { computeRefillAlertState } from '../../engines/rhythm/medicationSafety';
import { buildLockedIntervalsAndBlocks } from '../../engines/rhythm/timelineIntervals';
import { isSystemBlockId } from '../../engines/rhythm/timelineTypes';

export interface DayInsightInput {
  day: Pick<GeminiDayState, 'dateIso' | 'timeZone' | 'plan' | 'prayers' | 'blocks' | 'hydrationHistory' | 'runtime'>;
  profile: LifeProfile;
  calendarEvents: GoogleCalendarEventItem[];
  tasks: DayTask[];
  medications: MedicationItem[];
  habits: ResolvedHabitPlacement[];
  travel?: TravelState;
  rolloverMode?: TaskRolloverMode;
  allowsEventOverlap?: (id: string) => boolean;
}

interface Span {
  startMin: number;
  endMin: number;
}

interface ScheduledItem extends Span {
  id: string;
  title: string;
  allowOverlap?: boolean;
}

export interface DayConflict extends Span {
  id: string;
  kind: 'overlap' | 'prayer' | 'rest';
  title: string;
  otherTitle: string;
}

const MIN_GAP = 15;

function calendarSpans(input: DayInsightInput) {
  const { dateIso, timeZone } = input.day;
  const events = filterOutLegacyMedicationEvents(input.calendarEvents);
  return events.flatMap((event): ScheduledItem[] => {
    if (event.status === 'cancelled' || isAllDayLike(event) || !Number.isFinite(Date.parse(event.start))) return [];
    const start = parseIsoToTimeZoneInfo(event.start, timeZone);
    const end = Number.isFinite(Date.parse(event.end)) ? parseIsoToTimeZoneInfo(event.end, timeZone) : null;
    if (start.isAllDay || start.dateIso > dateIso) return [];
    if (start.dateIso < dateIso && (!end || end.isAllDay || end.dateIso < dateIso)) return [];
    const startMin = start.dateIso === dateIso ? start.minutesSinceMidnight : 0;
    const endMin = !end || end.isAllDay ? startMin + 15
      : end.dateIso > dateIso ? 1440 : end.minutesSinceMidnight;
    if (endMin <= startMin) return [];
    const key = `${event.calendarId ?? 'primary'}:${event.id}`;
    return [{
      id: `event:${key}`, title: event.summary, startMin, endMin,
      allowOverlap: input.allowsEventOverlap?.(event.id),
    }];
  });
}

function scheduledItems(input: DayInsightInput, weekday: number | undefined) {
  const { blocks, dateIso, prayers } = input.day;
  const calendar = calendarSpans(input);
  const byId = new Map(calendar.map((event) => [event.id, event]));
  const items: ScheduledItem[] = [];
  for (const block of blocks) {
    if (block.dateIso && block.dateIso !== dateIso) continue;
    const id = block.googleEventId
      ? `event:${block.googleCalendarId ?? 'primary'}:${block.googleEventId}` : `block:${block.id}`;
    // The live timeline owns moved and hidden copies of imported events.
    if (block.deleted || block.completed || block.isAllDay || block.source === 'prayer') {
      byId.delete(id);
      continue;
    }
    if (isSystemBlockId(block.id) || block.durationMin <= 0) continue;
    byId.delete(id);
    items.push({
      id, title: block.categoryAr, startMin: block.startMin, endMin: block.startMin + block.durationMin,
      allowOverlap: input.allowsEventOverlap?.(block.googleEventId ?? block.id),
    });
  }
  items.push(...byId.values());
  const tasks = selectTimedDayTasksOn(
    input.tasks.filter((task) => !task.deleted && !task.completed && !task.gridVisibility),
    dateIso, input.rolloverMode, { prayers, profile: input.profile, weekday },
  );
  for (const task of tasks) {
    items.push({
      id: `task:${task.id}`, title: task.title, startMin: task.startMin,
      endMin: task.startMin + (task.durationMin || POINT_TASK_SPAN_MIN), allowOverlap: task.allowOverlap,
    });
  }
  for (const { habit, dueToday, completedToday, slot } of input.habits) {
    if (!dueToday || completedToday || habit.reminderOnly || !slot) continue;
    items.push({ id: `habit:${habit.id}`, title: habit.title, startMin: slot.startMin, endMin: slot.endMin });
  }
  return items.sort((a, b) => a.startMin - b.startMin);
}

function findConflicts(
  items: ScheduledItem[],
  locks: ReturnType<typeof buildLockedIntervalsAndBlocks>['collisionIntervals'],
  nowMin: number,
) {
  const conflicts: DayConflict[] = [];
  const add = (a: ScheduledItem, b: Span, id: string, kind: DayConflict['kind'], otherTitle: string) => {
    const startMin = Math.max(0, a.startMin, b.startMin);
    const endMin = Math.min(1440, a.endMin, b.endMin);
    if (endMin > Math.max(startMin, nowMin)) {
      conflicts.push({ id: `${a.id}:${id}`, kind, title: a.title, otherTitle, startMin, endMin });
    }
  };
  for (const [index, item] of items.entries()) {
    if (item.endMin <= nowMin) continue;
    for (let next = index + 1; next < items.length && items[next].startMin < item.endMin; next++) {
      const other = items[next];
      if (!item.allowOverlap && !other.allowOverlap) add(item, other, other.id, 'overlap', other.title);
    }
    for (const lock of locks) {
      const kind = lock.kind === 'prayer' ? 'prayer' : 'rest';
      const title = kind === 'prayer' ? `صلاة ${lock.labelAr}`
        : lock.kind === 'suhoor' ? 'السحور' : lock.kind === 'nap' ? 'القيلولة' : 'النوم';
      add(item, lock, `${lock.kind}:${lock.startMin}`, kind, title);
    }
  }
  return conflicts.sort((a, b) => a.startMin - b.startMin);
}

function findFreeGaps(input: DayInsightInput, busy: Span[], nowMin: number) {
  const { dateIso, timeZone, plan, prayers } = input.day;
  const windows = computeFreeWindows({
    prayers, plan, profile: input.profile, todayIso: dateIso, timeZone, minGapMinutes: MIN_GAP,
  });
  const gaps: FreeWindow[] = [];
  const sorted = busy.sort((a, b) => a.startMin - b.startMin);
  function add(start: number, end: number) {
    const startMin = Math.ceil(start / 5) * 5;
    const endMin = Math.floor(end / 5) * 5;
    if (endMin - startMin >= MIN_GAP) {
      gaps.push({
        startMin, endMin, durationMin: endMin - startMin,
        label: getFreeWindowPeriodLabelAr(startMin, prayers, plan),
      });
    }
  }
  for (const window of windows) {
    let cursor = Math.max(window.startMin, nowMin);
    for (const item of sorted) {
      if (item.startMin >= window.endMin) break;
      if (item.endMin <= cursor) continue;
      add(cursor, item.startMin);
      cursor = Math.max(cursor, item.endMin);
    }
    add(cursor, window.endMin);
  }
  return gaps;
}

export function overdueTasks(tasks: DayTask[], dateIso: string) {
  return tasks.filter((task) => {
    const due = task.dueDate || task.scheduledDate;
    return !task.deleted && !task.completed && Boolean(due && due < dateIso);
  });
}

export function lowStockMedications(medications: MedicationItem[], dateIso: string) {
  return medications.filter((med) => {
    const end = realCourseEnd(med);
    return (!end || end >= dateIso) && (!med.createdDate || med.createdDate <= dateIso)
      && computeRefillAlertState(med, med.refillAlertDays ?? 3).shouldAlert;
  });
}

export function checkDay(input: DayInsightInput, now: Date) {
  const { dateIso, timeZone, prayers, plan } = input.day;
  const weekday = weekdayOfIso(dateIso);
  const localDate = getDateIsoInTimeZone(timeZone, now);
  const nowMin = localDate === dateIso ? getNowMinutesInTimeZone(timeZone, now) : localDate > dateIso ? 1440 : 0;
  const items = scheduledItems(input, weekday);
  const { collisionIntervals } = buildLockedIntervalsAndBlocks(prayers, plan, input.profile, weekday);
  return {
    conflicts: findConflicts(items, collisionIntervals, nowMin),
    freeGaps: findFreeGaps(input, [...items, ...collisionIntervals], nowMin),
    overdue: overdueTasks(input.tasks, dateIso),
    lowStock: lowStockMedications(input.medications, dateIso),
  };
}

export type DayCheck = ReturnType<typeof checkDay>;
