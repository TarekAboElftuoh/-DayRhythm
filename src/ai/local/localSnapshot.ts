/**
 * The live app state as short lines for the 4096-token local window. Same sources as Gemini's read tools,
 * but only the sections this message needs, and never more than `maxChars`.
 */
import { addDaysIso } from '../../engines/hydration/hydrationDays';
import { formatMinutes24h, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { coverage } from './localText';
import { dayOn, listNames, settingsNow, todayOf, type ItemKind, type LiveItem, type LocalState } from './liveState';
import { settingLabel } from './settingsKeys';

export type SnapshotSection = 'events' | 'tasks' | 'habits' | 'meds' | 'water' | 'now' | 'prayers' | 'activities' | 'memory';
export const ALL_SECTIONS: readonly SnapshotSection[] = ['events', 'tasks', 'habits', 'meds', 'water', 'now', 'prayers', 'activities'];

export interface SnapshotRequest {
  text: string; state: LocalState; items: readonly LiveItem[]; nowMs: number;
  sections: readonly SnapshotSection[]; settings?: readonly string[]; maxChars: number;
  /** Aliases only help the tool prompt; in chat the model would read them aloud. */
  aliases: boolean;
}

interface Block { label: string; rows: string[] }
const MAX_ROWS = 14;
const clip = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 44);
const WEEKDAY = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'UTC', weekday: 'long' });
const weekday = (iso: string) => WEEKDAY.format(new Date(`${iso}T12:00:00Z`));

export function timeLine(state: LocalState, nowMs: number): string {
  const today = todayOf(state, nowMs);
  const now = formatMinutes24h(getNowMinutesInTimeZone(state.timeZone, new Date(nowMs)));
  const next = [1, 2, 3, 4, 5, 6].map((n) => addDaysIso(today, n)).map((iso, i) => `${i ? weekday(iso) : `بكرة (${weekday(iso)})`} ${iso}`);
  return `دلوقتي ${weekday(today)} ${today} الساعة ${now}. ${next.join('، ')}.`;
}

function settingValue(state: LocalState, key: string): string {
  const value = settingsNow(state)[key];
  return value === undefined || value === null || (typeof value === 'object' && !Array.isArray(value)) ? '' : ` = ${JSON.stringify(value).slice(0, 40)}`;
}

const settingRows = (state: LocalState, keys: readonly string[]): string[] =>
  keys.map((key) => `${key}: ${settingLabel(key)}${settingValue(state, key)}`);

export function buildSnapshot(r: SnapshotRequest): string {
  const { state, nowMs, text } = r;
  const today = todayOf(state, nowMs);
  const day = dayOn(state, nowMs, today);
  const has = (section: SnapshotSection) => r.sections.includes(section);
  // Rows the message names come first, so trimming can never drop the item it is about.
  const rows = (kind: ItemKind, show: (item: LiveItem) => string): string[] => r.items.filter((item) => item.kind === kind)
    .map((item) => ({ item, hit: coverage(item.title, text) >= 0.5 }))
    .sort((a, b) => Number(b.hit) - Number(a.hit))
    .slice(0, MAX_ROWS)
    .map(({ item }) => `${r.aliases ? `${item.alias}=` : ''}${show(item)}`);
  const blocks: Block[] = [];
  const add = (label: string, list: string[], empty?: string) => {
    if (list.length) blocks.push({ label, rows: list });
    else if (empty) blocks.push({ label, rows: [empty] });
  };
  if (r.settings?.length) add('إعدادات', settingRows(state, r.settings));
  if (has('events')) {
    const zoned = new Intl.DateTimeFormat('en-GB', { timeZone: state.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const at = new Map(state.events.map(({ id, start }) => [id, start.length <= 10 ? 'طول اليوم'
      : /(?:Z|[+-]\d{2}:?\d{2})$/.test(start) ? zoned.format(new Date(start)) : start.slice(11, 16)]));
    add('مواعيد', rows('event', (item) => `${clip(item.title)} ${item.dateIso} ${at.get(item.id) ?? ''}`), 'مافيش');
    const known = new Set(state.events.map((event) => event.summary));
    add('جدول النهارده', (day?.events ?? []).filter((event) => !known.has(String(event.title)))
      .slice(0, 8).map((event) => `${clip(String(event.title))} ${/^\d{2}:\d{2}$/.test(String(event.start)) ? event.start : ''}`));
  }
  if (has('tasks')) {
    const byId = new Map(state.tasks.map((task) => [task.id, task]));
    add('مهام', rows('task', (item) => {
      const task = byId.get(item.id);
      return [clip(item.title), item.done ? 'خلصت' : '', task?.listId ? `[${task.listId}]` : '', item.dateIso, task?.scheduledTime].filter(Boolean).join(' ');
    }), 'مافيش');
    add('قوايم المهام', listNames(state));
  }
  if (has('habits')) {
    const placed = new Map((day?.habits ?? []).map((habit) => [habit.id, habit]));
    const status = new Map(state.habits.map((habit) => [habit.id, habit.status]));
    add('عادات', rows('habit', (item) => {
      const at = placed.get(item.id)?.at;
      return `${clip(item.title)} ${status.get(item.id) === 'planned' ? 'موقوفة' : item.done ? 'خلصت النهارده' : 'لسه'}${at ? ` ${at}` : ''}`;
    }));
  }
  if (has('meds')) {
    const dosesById = new Map(((day?.meds ?? []) as Array<{ id: string; doses?: Array<{ at: string; taken: boolean }> }>).map((med) => [med.id, med.doses]));
    const stored = new Map(state.medications.map((med) => [med.id, med]));
    add('أدوية', rows('med', (item) => {
      const doses = dosesById.get(item.id)?.map((dose) => `${dose.at} ${dose.taken ? 'اتاخد' : 'لسه'}`).join(' و') ?? stored.get(item.id)?.time24 ?? '';
      const left = stored.get(item.id)?.remainingDoses;
      return `${clip(item.title)} ${doses}${left !== undefined && left >= 0 ? ` باقي ${left}` : ''}`;
    }));
  }
  if (has('activities')) add('أنشطة', rows('activity', (item) => clip(item.title)));
  if (has('memory')) add('ذاكرة', rows('memory', (item) => clip(item.title)));
  if (has('water') && day?.water) {
    const water = day.water as { cupsDrunk: number | null; targetCups: number };
    add('مية', [`شرب ${water.cupsDrunk ?? 0} من ${water.targetCups} كوبايات`]);
  }
  if (has('now')) {
    const { pomodoro, activeAlert, shield } = state.day?.runtime ?? {};
    const phase = pomodoro?.isRunning ? 'شغالة' : pomodoro?.focusSession?.phase === 'paused' ? 'واقفة مؤقتًا' : '';
    add('شغال دلوقتي', [
      pomodoro && phase ? `جلسة تركيز ${phase} باقي ${Math.ceil(pomodoro.remainingSeconds / 60)} دقيقة` : 'مافيش جلسة تركيز',
      ...(activeAlert ? [`تنبيه: ${clip(activeAlert.title)}`] : []),
      ...(shield ? [`درع الشاشة ${shield.enabled ? 'مفعّل' : 'مقفول'}`] : []),
    ]);
  }
  if (has('prayers') && day?.prayers) add('صلاة', [Object.entries(day.prayers).map(([id, at]) => `${id} ${String(at)}`).join(' ')]);
  return fit(timeLine(state, nowMs), blocks, r.maxChars);
}

const render = (head: string, blocks: readonly Block[]) =>
  [head, ...blocks.filter(({ rows }) => rows.length).map(({ label, rows }) => `${label}: ${rows.join(' | ')}`)].join('\n');

/** Drops the last row of the longest section until everything fits; the clock line always stays. */
function fit(head: string, blocks: Block[], maxChars: number): string {
  let out = render(head, blocks);
  while (out.length > maxChars) {
    const longest = blocks.reduce((a, b) => b.rows.join().length > a.rows.join().length ? b : a, blocks[0]);
    if (!longest?.rows.length) return head;
    longest.rows.pop();
    out = render(head, blocks);
  }
  return out;
}
