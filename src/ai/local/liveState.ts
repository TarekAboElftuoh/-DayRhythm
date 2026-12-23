/** The live app state one local turn may use, read through the same code as Gemini's read tools. */
import type { ChatRequestPayload } from '../../services/gemini/config';
import type {
  CreativeActivityItem, DayTask, DynamicHabit, GoogleCalendarEventItem, MedicationItem, MemoryItem,
  ResolvedHabitPlacement, SettingsSnapshotContext,
} from '../../types/dayrhythm';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import type { GeminiDayState } from '../localReadState';
import { dateOf, getDay } from '../readDay';
import type { ReadToolContext } from '../readTools';

type Known<T, K extends keyof T> = Pick<T, K> & Partial<T>;

export interface LocalState {
  timeZone: string;
  day?: GeminiDayState;
  settingsSnapshot?: SettingsSnapshotContext;
  events: ReadonlyArray<Known<GoogleCalendarEventItem, 'id' | 'summary' | 'start'>>;
  tasks: ReadonlyArray<Known<DayTask, 'id' | 'title'>>;
  medications: ReadonlyArray<Known<MedicationItem, 'id' | 'name'>>;
  habits: ReadonlyArray<Known<DynamicHabit, 'id' | 'title'>>;
  resolvedHabits?: ResolvedHabitPlacement[];
  creative: ReadonlyArray<Known<CreativeActivityItem, 'id' | 'name'>>;
  memories?: ReadonlyArray<Known<MemoryItem, 'id' | 'ruleText'>>;
}

export type DayRead = ReturnType<typeof getDay>;

export function readContextOf(state: LocalState, nowMs: number): ReadToolContext {
  const payload = {
    message: '',
    settingsSnapshot: state.settingsSnapshot,
    memories: (state.memories ?? []).map(({ id, category, ruleText }) => ({ id, category: category ?? 'general', ruleText })),
    localReadState: {
      day: state.day, calendarEvents: state.events, dayTasks: state.tasks.filter((task) => !task.deleted),
      medications: state.medications, habits: state.habits, resolvedHabits: state.resolvedHabits,
    },
  } as unknown as ChatRequestPayload;
  return { payload, now: new Date(nowMs) };
}

/** One day exactly as `get_day` returns it; nothing when the state is too thin to compute it. */
export function dayOn(state: LocalState, nowMs: number, dateIso: string): DayRead | undefined {
  const date = dateOf(dateIso);
  if (!date) return undefined;
  const { payload, now } = readContextOf(state, nowMs);
  try {
    return getDay(payload, dateIso, date, now);
  } catch {
    return undefined;
  }
}

export const todayOf = (state: LocalState, nowMs: number): string =>
  state.day?.dateIso ?? getDateIsoInTimeZone(state.timeZone, new Date(nowMs));

export const listNames = (state: LocalState): string[] =>
  [...new Set(['عام', ...state.tasks.flatMap((task) => task.deleted || !task.listId ? [] : [task.listId])])];

/** Current settings as one flat record, whichever store each one lives in. */
export function settingsNow(state: LocalState): Record<string, unknown> {
  const { lifeProfile, appSettings, timeline, ...rest } = state.settingsSnapshot ?? {};
  return { ...rest, ...lifeProfile, ...timeline, ...appSettings };
}

export type ItemKind = 'event' | 'task' | 'habit' | 'med' | 'activity' | 'memory';
/** `alias` (e1, t2…) is what the model sees: short, cheap in tokens, and impossible to half-copy. */
export interface LiveItem { alias: string; kind: ItemKind; id: string; title: string; dateIso?: string; done?: boolean }

const number = (letter: string, kind: ItemKind, rows: Array<Omit<LiveItem, 'alias' | 'kind'>>): LiveItem[] =>
  rows.map((row, i) => ({ alias: `${letter}${i + 1}`, kind, ...row }));

export function indexItems(state: LocalState, nowMs: number): LiveItem[] {
  const today = todayOf(state, nowMs);
  const eventDate = (start: string) => start.length <= 10 || !/(?:Z|[+-]\d{2}:?\d{2})$/.test(start)
    ? start.slice(0, 10) : getDateIsoInTimeZone(state.timeZone, new Date(start));
  const events = state.events.map((event) => ({ id: event.id, title: event.summary, dateIso: eventDate(event.start), start: event.start }))
    .filter((event) => event.dateIso >= today)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(({ id, title, dateIso }) => ({ id, title, dateIso }));
  const tasks = state.tasks.filter((task) => !task.deleted)
    .map((task) => ({ id: task.id, title: task.title, dateIso: task.scheduledDate ?? task.dueDate, done: Boolean(task.completed) }))
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.dateIso ?? '9999').localeCompare(b.dateIso ?? '9999'));
  return [
    ...number('e', 'event', events),
    ...number('t', 'task', tasks),
    ...number('h', 'habit', state.habits.map((habit) => ({ id: habit.id, title: habit.title, done: habit.completedDates?.includes(today) }))),
    ...number('m', 'med', state.medications.map((med) => ({ id: med.id, title: med.name }))),
    ...number('c', 'activity', state.creative.map((activity) => ({ id: activity.id, title: activity.name }))),
    ...number('r', 'memory', (state.memories ?? []).map((memory) => ({ id: memory.id, title: memory.ruleText }))),
  ];
}
