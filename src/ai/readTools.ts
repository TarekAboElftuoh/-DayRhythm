import type { ChatRequestPayload } from '../services/gemini/config';
import { addDaysIso } from '../engines/hydration/hydrationDays';
import { doseEntriesOn, doseKeyOf } from '../engines/rhythm/medDayContext';
import { dateOf, getDay, getReadDate, getWaterHistory } from './readDay';
import type { ActionDefinition } from './registry';
import { getCloudMemories } from './memoryStore';
import { conflictsWithSettings } from './memory/settingsConflicts';
import { readLiveStatus } from './readLiveStatus';
import { selectWireTasks, taskDetails } from './wireTask';
import { DEFAULT_LISTS, loadLists } from '../utils/dayTaskLists';
import { ARCHIVE_LIST } from '../components/rituals/ritualWindow';

export interface ReadToolContext {
  payload: ChatRequestPayload;
  now: Date;
}

function readDay({ dateIso }: Record<string, unknown>, { payload, now }: ReadToolContext) {
  const date = dateOf(dateIso);
  if (typeof dateIso !== 'string' || !date) return { error: 'dateIso must be a valid YYYY-MM-DD date' };
  const result = getDay(payload, dateIso, date, now);
  const all = payload.localReadState?.dayTasks;
  if (!all || !('tasks' in result) || !result.tasks) return result;
  const byId = new Map(all.map((t) => [t.id, t]));
  const onDay = new Set(result.tasks.map((t) => t.id));
  const other = all.filter((t) => !t.completed && t.listId !== ARCHIVE_LIST && !onDay.has(t.id));
  return {
    ...result,
    // `at` already reflects the rollover mode, so the raw stored time is not repeated.
    tasks: result.tasks.map((row) => {
      const full = byId.get(row.id);
      if (!full) return row;
      const { time: _time, ...details } = taskDetails(full);
      return { ...details, ...row };
    }),
    // The requested day's tasks are already above; the id doubles as the list name and every row is open.
    openTasks: selectWireTasks(other).map(({ taskListTitle: _title, status: _status, ...row }) => row),
    taskLists: [...new Set([...DEFAULT_LISTS, ...loadLists(), ...all.filter((t) => !t.deleted).map((t) => t.listId)])].filter((l) => l !== ARCHIVE_LIST),
  };
}

function readHistory({ metric, rangeDays }: Record<string, unknown>, { payload, now }: ReadToolContext) {
  if (metric !== 'water' && metric !== 'meds' && metric !== 'habits') return { error: 'Unknown history metric' };
  if (typeof rangeDays !== 'number' || !Number.isInteger(rangeDays) || rangeDays < 1 || rangeDays > 31) {
    return { error: 'rangeDays must be an integer from 1 to 31' };
  }
  const { todayIso } = getReadDate(payload, now);
  const fromDate = addDaysIso(todayIso, 1 - rangeDays);
  const shared = { metric, fromDate, throughDate: todayIso };
  if (metric === 'water') {
    const days = getWaterHistory(payload, todayIso).filter(({ dateIso }) => dateIso >= fromDate && dateIso <= todayIso);
    return { ...shared, days };
  }
  const local = payload.localReadState;
  const dates = Array.from({ length: rangeDays }, (_, i) => addDaysIso(fromDate, i));
  if (metric === 'meds') {
    const medications = (local?.medications ?? payload.medications ?? []).map(({ id, name }) => ({ id, name }));
    const days = dates.map((dateIso) => ({
      dateIso,
      taken: local?.medications.flatMap((med) => {
        const doses = doseEntriesOn(med, dateIso).map(doseKeyOf);
        return doses.length ? [{ id: med.id, doses }] : [];
      }) ?? (payload.medications ?? []).flatMap((med) => {
        const takenToday = dateIso === todayIso && med.takenToday;
        const doses = takenToday && med.takenDosesToday?.length ? med.takenDosesToday
          : med.takenDates?.includes(dateIso) || takenToday ? med.times24?.length ? med.times24 : [med.time24 || 'day'] : [];
        return doses.length ? [{ id: med.id, doses }] : [];
      }),
    }));
    return { ...shared, medications, days };
  }
  const habits = local?.habits.map(({ id, title }) => ({ id, title })) ?? [];
  const days = dates.map((dateIso) => ({
    dateIso,
    completed: (local?.habits ?? []).filter((habit) => habit.completedDates.includes(dateIso)).map((habit) => habit.id),
  }));
  return local ? { ...shared, habits, days } : { ...shared, available: false };
}

function readSettings({ path }: Record<string, unknown>, { payload }: ReadToolContext) {
  const settings = payload.settingsSnapshot;
  if (!settings) return { error: 'Settings are unavailable' };
  if (path === undefined) return { settings };
  if (typeof path !== 'string' || !path.trim()) return { error: 'path must be a nonempty dot-path' };
  let value: unknown = settings;
  for (const part of path.trim().split('.')) {
    if (typeof value !== 'object' || value === null) return { error: 'Settings path was not found' };
    value = Object.entries(value).find(([key]) => key === part)?.[1];
    if (value === undefined) return { error: 'Settings path was not found' };
  }
  return { path, value };
}

function searchMemory({ query }: Record<string, unknown>, { payload }: ReadToolContext) {
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase()
    .replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const words = typeof query === 'string' ? normalize(query.trim()).match(/[\p{L}\p{N}]+/gu) : null;
  if (!words) return { error: 'query must contain a keyword' };
  const terms = [...new Set(words)];
  const phrase = words.join(' ');
  const saved = getCloudMemories().map(({ id, kind, text, trigger, source }) => ({
    id, category: kind, ruleText: text, trigger, source,
  }));
  const seen = new Set<string>();
  const unique = [...saved, ...(payload.memories ?? [])].filter((memory) => {
    const key = normalize(memory.ruleText.trim());
    if (seen.has(key) || conflictsWithSettings(memory.ruleText, payload.settingsSnapshot?.lifeProfile)) return false;
    seen.add(key);
    return true;
  });
  const matches = unique.map((memory) => {
    const trigger = 'trigger' in memory && typeof memory.trigger === 'string' ? memory.trigger : '';
    const text = normalize(`${memory.ruleText} ${memory.category} ${trigger}`);
    const score = terms.filter((term) => text.includes(term)).length + (text.includes(phrase) ? terms.length : 0);
    return { memory, score };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 12);
  return { matches: matches.map(({ memory }) => memory) };
}

export const READ_TOOLS: ActionDefinition[] = [
  {
    id: 'get_day', riskLevel: 'read', handler: readDay,
    description: 'Read scheduled events, prayer times, sun sessions, habits, water and medication status on a date in the active time zone. Also returns up to 30 open tasks (priority, time, duration, subtasks, repeat, notes) and the task list names.',
    schema: { type: 'OBJECT', required: ['dateIso'], properties: { dateIso: { type: 'STRING', description: 'YYYY-MM-DD' } } },
  },
  {
    id: 'get_history', riskLevel: 'read', handler: readHistory,
    description: 'Read locally recorded water, medication or habit history for recent dates, including today.',
    schema: {
      type: 'OBJECT', required: ['metric', 'rangeDays'],
      properties: {
        metric: { type: 'STRING', enum: ['water', 'meds', 'habits'] },
        rangeDays: { type: 'INTEGER', description: 'Number of days from 1 to 31' },
      },
    },
  },
  {
    id: 'get_settings', riskLevel: 'read', handler: readSettings,
    description: 'Read current app settings and life profile, or a single setting by dot-path.',
    schema: { type: 'OBJECT', properties: { path: { type: 'STRING', description: 'For example appSettings.waterRemindersEnabled' } } },
  },
  {
    id: 'search_memory', riskLevel: 'read', handler: searchMemory,
    description: 'Look up saved user memories and rules by relevant words.',
    schema: { type: 'OBJECT', required: ['query'], properties: { query: { type: 'STRING' } } },
  },
  {
    id: 'get_live_status', riskLevel: 'read', handler: readLiveStatus,
    description: 'Read what is active right now: the ringing alert and its occurrenceKey, focus session and blocks, screen shield, periodic rituals and water.',
    schema: { type: 'OBJECT', properties: {} },
  },
];
