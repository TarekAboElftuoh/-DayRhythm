/** Arabic answers built by code from the same day data Gemini's `get_day` reads. */
import { coverage, clock, dayLabel } from './localText';
import { dayOn, todayOf, type DayRead, type LocalState } from './liveState';
import type { ReadQuestion, ReadTopic } from './readQuestion';

const MAX_ROWS = 10;
const PRAYER_NAMES: ReadonlyArray<[string, string]> = [
  ['fajr', 'الفجر'], ['sunrise', 'الشروق'], ['dhuhr', 'الضهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشا'],
];

function section(title: string, rows: string[], empty: string): string {
  if (!rows.length) return empty;
  const more = rows.length > MAX_ROWS ? [`وفيه ${rows.length - MAX_ROWS} كمان.`] : [];
  return [`${title}:`, ...rows.slice(0, MAX_ROWS).map((row) => `• ${row}`), ...more].join('\n');
}

const line = (...parts: Array<string | false | undefined>) => parts.filter(Boolean).join(' · ');

function eventRows(day: DayRead, state: LocalState): string[] {
  const local = new Intl.DateTimeFormat('en-GB', { timeZone: state.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const time = (start: string) => /^\d{2}:\d{2}$/.test(start) ? start
    : /(?:Z|[+-]\d{2}:?\d{2})$/.test(start) ? local.format(new Date(start)) : start.slice(11, 16);
  return day.events.map((event) => ({ title: String(event.title ?? ''), at: event.allDay ? '' : time(String(event.start)) }))
    .sort((a, b) => a.at.localeCompare(b.at))
    .map(({ title, at }) => line(at ? clock(at) : 'طول اليوم', title));
}

function taskRows(state: LocalState, q: ReadQuestion, today: string): string[] {
  const inList = (listId?: string) => !q.list || listId === q.list;
  return state.tasks.filter((task) => !task.deleted && inList(task.listId))
    .map((task) => ({ task, date: task.scheduledDate ?? task.dueDate }))
    // Without a day in the question, every open task counts; finished ones only belong to a named day.
    .filter(({ task, date }) => q.anyDate ? !task.completed : date === q.dateIso && !(q.open && task.completed))
    .sort((a, b) => `${a.date ?? '9999'}${a.task.scheduledTime ?? '99'}`.localeCompare(`${b.date ?? '9999'}${b.task.scheduledTime ?? '99'}`))
    .map(({ task, date }) => line(
      `${task.title}${task.completed ? ' (خلصت)' : ''}`,
      q.anyDate && (date ? dayLabel(date, today) : 'من غير يوم'),
      task.scheduledTime && clock(task.scheduledTime), !q.list && task.listId && task.listId !== 'عام' && `قائمة ${task.listId}`,
    ));
}

function medRows(day: DayRead, state: LocalState, text: string): string[] {
  const named = (name: string) => coverage(name, text) >= 0.6;
  const meds = (day.meds ?? []) as Array<{ id: string; name: string; doses?: Array<{ at: string; taken: boolean }>; taken: unknown }>;
  const wanted = meds.some((med) => named(med.name)) ? meds.filter((med) => named(med.name)) : meds;
  return wanted.map((med) => {
    const left = state.medications.find(({ id }) => id === med.id)?.remainingDoses;
    const doses = (med.doses ?? []).map((dose) => `${clock(dose.at)} ${dose.taken ? '(اتاخدت)' : '(لسه)'}`).join('، ');
    return line(med.name, doses || 'من غير ميعاد ثابت', left !== undefined && left >= 0 && `باقي ${left} جرعة`);
  });
}

function focusText(state: LocalState): string {
  const pomodoro = state.day?.runtime?.pomodoro;
  const paused = pomodoro?.focusSession?.phase === 'paused';
  if (!pomodoro || (!pomodoro.isRunning && !paused)) return 'مافيش جلسة تركيز شغالة دلوقتي.';
  const title = pomodoro.focusSession?.title;
  return `جلسة التركيز${title ? ` «${title}»` : ''} ${pomodoro.isRunning ? 'شغالة' : 'واقفة مؤقتًا'}، وباقي فيها ${Math.max(1, Math.ceil(pomodoro.remainingSeconds / 60))} دقيقة.`;
}

function waterText(day: DayRead): string {
  const water = day.water as { cupsDrunk: number | null; targetCups: number; nextCup?: string | null } | null;
  if (!water || water.cupsDrunk === null) return 'مافيش سجل مية لليوم ده.';
  const left = Math.max(0, water.targetCups - water.cupsDrunk);
  return `المية: شربت ${water.cupsDrunk} من ${water.targetCups} كوبايات، ${left ? `فاضل ${left}` : 'وكده كملت الهدف'}${water.nextCup ? `، والجاية ${clock(water.nextCup)}` : ''}.`;
}

export function answerQuestion(q: ReadQuestion, text: string, state: LocalState, nowMs: number): string | undefined {
  const today = todayOf(state, nowMs);
  const label = dayLabel(q.dateIso, today);
  const day = dayOn(state, nowMs, q.dateIso);
  const say = (topic: ReadTopic): string | undefined => {
    if (topic === 'tasks') {
      const where = `${q.list ? ` في قائمة ${q.list}` : ''}${q.anyDate ? '' : ` يوم ${label}`}`;
      return section(`المهام${where}`, taskRows(state, q, today), `مافيش مهام${q.anyDate ? ' مفتوحة' : ''}${where}.`);
    }
    if (topic === 'focus') return focusText(state);
    if (topic === 'alert') {
      const alert = state.day?.runtime?.activeAlert;
      return alert ? `التنبيه الشغال دلوقتي: «${alert.title}».` : 'مافيش تنبيه شغال دلوقتي.';
    }
    if (topic === 'shield') {
      const shield = state.day?.runtime?.shield;
      if (!shield) return undefined;
      return !shield.enabled ? 'درع الشاشة مقفول.' : shield.snoozeUntilEpochMs > nowMs ? 'درع الشاشة مفعّل بس واخد غفوة دلوقتي.' : 'درع الشاشة مفعّل.';
    }
    // Without a profile the day cannot be computed, and an empty answer would read as "you are free".
    if (!day || (!state.day && !state.settingsSnapshot?.lifeProfile)) return undefined;
    if (topic === 'events') return section(`المواعيد ${label}`, eventRows(day, state), `مافيش مواعيد ${label}.`);
    if (topic === 'water') return waterText(day);
    if (topic === 'meds') return section(`الأدوية ${label}`, medRows(day, state, text), `مافيش أدوية متسجلة ${label}.`);
    if (topic === 'habits') {
      const paused = q.dateIso === today ? state.habits.filter((habit) => habit.status === 'planned').map((habit) => line(habit.title, 'موقوفة مؤقتًا')) : [];
      const rows = (day.habits ?? []).filter((habit) => !(q.open && habit.completed))
        .map((habit) => line(String(habit.title), habit.at ? clock(String(habit.at)) : '', habit.completed ? '(خلصت)' : '(لسه)'));
      return section(`العادات ${label}`, [...rows, ...(q.open ? [] : paused)], `مافيش عادات ${q.open ? 'باقية ' : ''}${label}.`);
    }
    if (topic === 'prayers') {
      const times = day.prayers as Record<string, string> | null;
      if (!times) return undefined;
      const one = PRAYER_NAMES.filter(([, name]) => coverage(name, text.replace(/الظهر/gu, 'الضهر').replace(/العشاء/gu, 'العشا')) === 1);
      const rows = (one.length ? one : PRAYER_NAMES).filter(([id]) => times[id]).map(([id, name]) => `${name} ${clock(times[id])}`);
      return one.length ? `${rows.join('، ')} (${label}).` : section(`مواقيت الصلاة ${label}`, rows, '');
    }
    const habits = (day.habits ?? []).filter((habit) => !habit.completed).map((habit) => String(habit.title));
    const parts = [
      eventRows(day, state).length ? section('المواعيد', eventRows(day, state), '') : '',
      section('المهام', taskRows(state, { ...q, anyDate: false, open: true }, today), ''),
      habits.length ? `العادات اللي لسه: ${habits.slice(0, 6).join('، ')}.` : '',
      medRows(day, state, '').length ? section('الأدوية', medRows(day, state, ''), '') : '',
      q.dateIso === today ? waterText(day) : '',
    ].filter(Boolean);
    const busy = parts.length > (q.dateIso === today ? 1 : 0);
    return `${busy ? `ده اللي عندك ${label}:` : `يومك فاضي ${label}، مافيش مواعيد ولا مهام.`}\n${parts.join('\n')}`.trim();
  };
  const answers = q.topics.map(say).filter((answer): answer is string => Boolean(answer));
  return answers.length ? answers.join('\n') : undefined;
}

/** Past days, from the `get_history` result. */
export function answerHistory(result: unknown, today: string): string | undefined {
  const { metric, days, medications, habits } = (result ?? {}) as Record<string, Array<Record<string, unknown>> & string>;
  if (!Array.isArray(days)) return undefined;
  const names = new Map([...(medications ?? []), ...(habits ?? [])].map((row) => [row.id, String(row.name ?? row.title)]));
  const rows = [...days].reverse().map((row) => {
    const label = dayLabel(String(row.dateIso), today);
    if (metric === 'water') return `${label}: ${String(row.cupsDrunk)} من ${String(row.targetCups)} كوبايات`;
    const done = metric === 'meds' ? (row.taken as Array<{ id: string }>).map(({ id }) => id) : row.completed as string[];
    return `${label}: ${done.length ? done.map((id) => names.get(id) ?? '').filter(Boolean).join('، ') : 'مافيش حاجة متسجلة'}`;
  });
  return section(metric === 'water' ? 'سجل المية' : metric === 'meds' ? 'سجل الأدوية' : 'سجل العادات', rows, 'مافيش سجل للفترة دي.');
}
