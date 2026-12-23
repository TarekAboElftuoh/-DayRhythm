/** Turns the model's rough tool call into exact arguments, or into one short question when a detail is missing. */
import { invalidTitle } from '../router/inquiry';
import { normalizePhrase } from '../egyptian/normalize';
import { calendarItem, taskItem } from './localSchedule';
import { cleanTitle, numbersIn, onlySaid, timesWereSaid, validOnly, type Item } from './localDetails';
import { listNames, type ItemKind, type LiveItem, type LocalState } from './liveState';
import { findTarget } from './localTargets';
import { clock, coverage, cutPhrase } from './localText';
import { REMEMBER } from './localTools';
import { readWhen, type When } from './localWhen';
import { dropProtected } from './settingsKeys';
import { resolveTaskListMove } from './taskListMove';

export interface ArgsRequest { text: string; state: LocalState; items: readonly LiveItem[]; nowMs: number; /** Another call shares this message, so its words are not all about this item. */ shared?: boolean }
export interface ItemRequest extends ArgsRequest { when: When; /** The message is about one item, so its dates belong to it. */ single: boolean; /** The words about this item only. */ focus: string }
export type FixedItem = Item | { ask: string } | { say: string };
export type FixedArgs = { args: Record<string, unknown> } | { ask: string } | { say: string };

const TARGETS: Record<string, { kind: ItemKind; id: string; title: string; fresh: string[] }> = {
  propose_calendar_actions: { kind: 'event', id: 'eventId', title: 'title', fresh: ['create'] },
  propose_task_actions: { kind: 'task', id: 'taskId', title: 'title', fresh: ['create'] },
  propose_medication_actions: { kind: 'med', id: 'medicationId', title: 'name', fresh: ['add'] },
  propose_creative_actions: { kind: 'activity', id: 'activityId', title: 'name', fresh: ['add'] },
  propose_habit_actions: { kind: 'habit', id: 'habitId', title: 'title', fresh: ['add'] },
  propose_memory_actions: { kind: 'memory', id: 'memoryId', title: 'ruleText', fresh: ['add'] },
};

const RENAME = /(?:^| )(?:و|ف)?(?:سمي|سميها|سميه|اسمها|اسمه|الاسم|العنوان|عنوانها)(?= |$)/u;
const UNDO = /(?:^| )(?:شيل|الغي|لغي|رجع|مش|لسه)(?= |$)/u;

const ANCHOR: Record<string, string> = {
  'after fajr': 'after-fajr', 'after sunrise': 'sunrise-light', 'after dhuhr': 'after-dhuhr', 'after asr': 'after-asr',
  'before maghrib': 'pre-maghrib', 'after maghrib': 'after-maghrib', 'after isha': 'after-isha',
};

/** Writing one time replaces the whole list, so a medicine with several doses needs all of them spelled out. */
function losesDoses(item: Item, r: ItemRequest): string | undefined {
  const stored = r.state.medications.find((med) => med.id === item.medicationId || med.name.trim() === String(item.name).trim());
  const now = stored?.times24 ?? [];
  const next = Array.isArray(item.times24) ? item.times24.length : item.time24 ? 1 : 0;
  if (item.operation === 'mark_taken' || item.operation === 'remove' || !next || next >= now.length) return undefined;
  return `«${stored?.name}» ليه ${now.length} جرعات: ${now.map(clock).join('، ')}. اكتب كل المواعيد الجديدة في رسالة واحدة عشان مافيش جرعة تضيع.`;
}

function medItem(item: Item, r: ItemRequest): FixedItem {
  const out = onlySaid(validOnly(item, ['courseEndDate'], ['time24']), r.text);
  const times = Array.isArray(out.times24) ? out.times24 : [];
  // Dose times are never guessed: only an hour the user said survives.
  if (!r.when.hintsTime || !times.length || !timesWereSaid(times, r.text)) delete out.times24;
  if (!r.when.hintsTime || !timesWereSaid([out.time24], r.text)) delete out.time24;
  // "10 الصبح و10 بالليل": both hours were said, so the list stands.
  const several = Array.isArray(out.times24) && out.times24.length > 1;
  if (r.single && r.when.time24 && !several) { out.time24 = r.when.time24; delete out.times24; }
  if (Array.isArray(out.times24)) out.time24 = (out.times24 as string[])[0];
  if (!r.when.hintsDate) delete out.courseEndDate;
  if (!r.when.anchor) delete out.doseAnchors;
  if (!r.when.hintsDate && !r.when.recurrence) delete out.daysOfWeek;
  const lost = losesDoses(out, r);
  return lost ? { say: lost } : out;
}

function habitItem(item: Item, r: ItemRequest, target: LiveItem | undefined): FixedItem {
  const out = { ...item };
  if (out.operation === 'toggle_today' && target?.done && !UNDO.test(normalizePhrase(r.text))) {
    return { say: `عادة «${target.title}» متعلّم عليها إنها خلصت النهارده فعلًا.` };
  }
  const { anchor, recurrence } = r.when;
  const link = anchor && ANCHOR[`${anchor.relation === 'before' ? 'before' : 'after'} ${anchor.prayer}`];
  if (anchor && (!link || anchor.relation === 'at' || anchor.offsetMinutes)) {
    return { ask: 'محتاج أعرف أربط العادة بعد أنهي صلاة؟ ينفع كمان قبل المغرب.' };
  }
  if (link) out.anchor = link;
  else {
    const clean = normalizePhrase(r.text);
    const wake = /صحيان|استيقاظ|اصحي|الصبح/u.test(clean);
    const named = wake || /نوم|انام|شروق|ضحي|شمس|الظهر|المسا|فاضي|فراغ/u.test(clean);
    if (!named || (out.anchor === 'after-wake' && !wake)) delete out.anchor;
    if (out.operation === 'add' && !out.anchor) {
      return { ask: 'محتاج أعرف أربط العادة بإيه؟ مثلًا بعد الفجر ولا بعد ما تصحى؟' };
    }
  }
  if (r.single && r.when.spanMin) out.durationMin = r.when.spanMin;
  else if (typeof out.durationMin === 'number' && !numbersIn(r.text).has(out.durationMin)) delete out.durationMin;
  if (typeof recurrence === 'object') out.daysOfWeek = [recurrence.weekday];
  else if (recurrence === 'daily' || !r.when.hintsDate) delete out.daysOfWeek;
  return out;
}

function creativeItem(item: Item, r: ItemRequest): FixedItem {
  const out = onlySaid(validOnly(item, ['expiresOnDate'], ['scheduledTime24']), r.text);
  if (r.single && r.when.spanMin) out.sessionMinutes = r.when.spanMin;
  else if (typeof out.sessionMinutes === 'number' && !numbersIn(r.text).has(out.sessionMinutes)) delete out.sessionMinutes;
  if (r.when.time24) out.scheduledTime24 = r.when.time24;
  else if (!r.when.hintsTime) delete out.scheduledTime24;
  if (!r.when.hintsDate) delete out.expiresOnDate;
  return out;
}

function runtimeItem(tool: string, item: Item, r: ItemRequest): FixedItem {
  const out = { ...item };
  const clean = normalizePhrase(r.text);
  const numbers = numbersIn(r.text);
  if (tool === 'propose_alarm_actions') {
    const key = r.state.day?.runtime?.activeAlert?.occurrenceKey;
    if (!key) return { say: 'مافيش تنبيه شغال دلوقتي عشان أتعامل معاه.' };
    return { ...out, occurrenceKey: key, ...(out.operation === 'snooze_active' && r.when.spanMin ? { minutes: r.when.spanMin } : {}) };
  }
  if (tool === 'propose_hydration_actions') {
    if (out.operation === 'add_cups') {
      const said = [...numbers].find((n) => n >= 1 && n <= 6);
      out.cups = said ?? 1;
      if (r.when.dateIso && r.when.dateIso < r.when.todayIso) out.dateIso = r.when.dateIso;
      else delete out.dateIso;
    }
    return out;
  }
  if (tool === 'propose_focus_actions' && out.operation === 'start') {
    delete out.blockId;
    return { ...out, minutes: r.when.spanMin ?? (numbers.has(Number(out.minutes)) ? out.minutes : 25) };
  }
  // "اقفل الدرع نص ساعة" is a pause; switching it off for good would lose the half hour.
  if (tool === 'propose_shield_actions' && out.operation === 'disable' && r.when.spanMin) out.operation = 'snooze';
  if (tool === 'propose_shield_actions' && out.operation === 'snooze') {
    const minutes = r.when.spanMin ?? out.minutes;
    return r.when.spanMin || numbers.has(Number(minutes)) ? { ...out, minutes } : { ask: 'محتاج أعرف أوقف الدرع كام دقيقة؟' };
  }
  if (tool === 'propose_ritual_actions' && out.operation === 'postpone') {
    const days = /(?:^| )اسبوع(?= |$)/u.test(clean) ? 7 : [...numbers][0];
    return days ? { ...out, days } : { ask: 'محتاج أعرف أأجّلها كام يوم؟' };
  }
  return out;
}

function fixItem(tool: string, raw: Item, r: ItemRequest): FixedItem {
  const spec = TARGETS[tool];
  if (!spec) return runtimeItem(tool, raw, r);
  const item = { ...raw };
  const rule = spec.kind === 'memory' ? REMEMBER.exec(normalizePhrase(r.text)) : null;
  if (rule) {
    // "افتكر إني…" is a new fact, even when it sounds like an older one.
    item.operation = 'add';
    if (coverage(String(item.ruleText ?? ''), r.text) < 0.75) item.ruleText = cutPhrase(r.text, REMEMBER);
  }
  const isNew = spec.fresh.includes(String(item.operation));
  let target: LiveItem | undefined;
  if (isNew) {
    delete item[spec.id];
    if (spec.kind !== 'memory') item[spec.title] = cleanTitle(item[spec.title], r.text, r.focus);
    if (!item[spec.title]) return { ask: 'محتاج أعرف الاسم إيه؟' };
  } else {
    // In "move it to Thursday" the day is the new one, so it only helps to find what is being deleted or finished.
    const dateIso = raw.operation === 'update' ? undefined : r.when.dateIso;
    const found = findTarget(spec.kind, { ref: item[spec.id], title: item[spec.title], text: r.focus, dateIso }, r.items);
    if ('ask' in found) return found;
    target = found.item;
    item[spec.id] = target.id;
    // Executors write the title back, so an echo of it must be the stored one unless this is a rename.
    if (spec.kind !== 'memory' || raw.operation === 'remove') {
      const renamed = raw.operation === 'update' && RENAME.test(normalizePhrase(r.text)) && item[spec.title];
      if (renamed && invalidTitle(String(item[spec.title]))) return { ask: 'محتاج أعرف الاسم الجديد إيه؟' };
      if (!renamed) item[spec.title] = target.title;
    }
  }
  if (tool === 'propose_calendar_actions') return calendarItem(item, r, target);
  if (tool === 'propose_task_actions') return taskItem(item, r, listNames(r.state));
  if (tool === 'propose_medication_actions') return medItem(item, r);
  if (tool === 'propose_habit_actions') return habitItem(item, r, target);
  if (tool === 'propose_creative_actions') return creativeItem(item, r);
  return { category: 'general', ...item };
}

const PAUSE_REASONS: ReadonlyArray<[RegExp, string]> = [
  [/سفر|مسافر/u, 'travel'], [/تعبان|عيان|مريض|مرض|دور برد/u, 'illness'], [/صيام|صايم/u, 'fasting'],
];

/** A number or an hour in a settings change must come from the message; everything else shows as before → after on the card. */
function settingsArgs(patch: Item, r: ArgsRequest): FixedArgs {
  const when = readWhen(r.text, r.state, r.nowMs);
  const counted = numbersIn(r.text).size > 0 || when.spanMin !== undefined || /(?:^| )(?:لتر|لترين|ساعه|نص|ربع)(?= |$)/u.test(normalizePhrase(r.text));
  const out: Item = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key.endsWith('24')) {
      if (when.ask) return { ask: when.ask };
      const only = Object.keys(patch).filter((name) => name.endsWith('24')).length === 1;
      if (value === '' || when.hintsTime || counted) out[key] = only && when.time24 ? when.time24 : value;
    } else if (typeof value !== 'number' || value === 0 || counted) out[key] = value;
  }
  // The day the user named is the end of a trip or a pause, or the day itself for one-day modes.
  const { dateIso } = when;
  const nested = (key: string, field: string) => {
    if (dateIso && out[key] && typeof out[key] === 'object') out[key] = { ...out[key], [field]: dateIso };
  };
  nested('travelState', 'returnDate');
  nested('habitPause', 'endDate');
  if (dateIso && out.habitPause && typeof out.habitPause === 'object') {
    const until = /(?:^| )(?:لحد|لغايه|حتي)(?= |$)/u.test(normalizePhrase(r.text));
    out.habitPause = { ...out.habitPause, startDate: until ? when.todayIso : dateIso };
  }
  if (out.habitPause && typeof out.habitPause === 'object' && (out.habitPause as Item).kind !== 'none') {
    const clean = normalizePhrase(r.text);
    const kind = PAUSE_REASONS.find(([pattern]) => pattern.test(clean))?.[1] ?? 'rest';
    out.habitPause = { ...out.habitPause, kind };
  }
  for (const key of ['lowEnergyDateKey', 'oneTimeSilenceDateKey']) if (out[key]) out[key] = dateIso ?? when.todayIso;
  return { args: { patch: out } };
}

export function finishArgs(tool: string, args: Record<string, unknown>, request: ArgsRequest): FixedArgs {
  if (tool === 'update_app_settings') {
    const patch = args.patch && typeof args.patch === 'object' ? args.patch as Record<string, unknown> : {};
    return settingsArgs(dropProtected(patch), request);
  }
  const key = Object.keys(args).find((name) => Array.isArray(args[name]));
  if (!key) return { args };
  // The same item twice is the model repeating itself.
  const rows = [...new Map((args[key] as Item[]).map((row) => [JSON.stringify(row), row])).values()];
  if (tool === 'propose_task_actions' && rows.length === 1 && rows[0].operation === 'update') {
    const move = resolveTaskListMove(request.text, request.state, rows[0].taskListId);
    if (move) return 'ask' in move ? move : { args: { [key]: [move.task] } };
  }
  const when = readWhen(request.text, request.state, request.nowMs);
  const single = rows.length === 1 && !when.conflict && !request.shared;
  if (single && when.ask && !['delete', 'remove', 'complete', 'reopen'].includes(String(rows[0].operation))) return { ask: when.ask };
  const fixed: Item[] = [];
  for (const row of rows) {
    const focus = rows.length === 1 && !request.shared ? request.text : String(row.title ?? row.name ?? row.ruleText ?? request.text);
    const next = fixItem(tool, row, { ...request, focus, when, single });
    if ('ask' in next) return { ask: String(next.ask) };
    if ('say' in next) return { say: String(next.say) };
    fixed.push(next);
  }
  return { args: { [key]: fixed } };
}
