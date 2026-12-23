/** Keeps only details the user really said: small models like to fill empty fields with guesses. */
import { egyptianNumber, NUMBER } from '../egyptian/numbers';
import { normalizeEgyptian, normalizePhrase } from '../egyptian/normalize';
import { coverage, cutPhrase, isDate, isTime, keywords } from './localText';
import { invalidTitle } from '../router/inquiry';
import { withoutWhen, type When } from './localWhen';

export type Item = Record<string, unknown>;

export function numbersIn(text: string): Set<number> {
  const clean = normalizeEgyptian(text);
  const found = [...clean.matchAll(new RegExp(`(?:^|[^\\p{L}\\p{N}])(${NUMBER})(?=$|[^\\p{L}\\p{N}])`, 'gu'))].map((m) => egyptianNumber(m[1]));
  if (/(?:مرتين|كوبايتين|حبتين|جرعتين|يومين|ساعتين|جلستين|اسبوعين)/u.test(clean)) found.push(2);
  return new Set(found);
}

const URGENT = /(?:^| )(?:ضروري|ضروريه|عاجل|عاجله|مستعجل|مستعجله|urgent|اولويه (?:عاليه|قصوي)|مهمه (?:جدا|اوي))(?= |$)/u;
const LOW = /(?:^| )(?:اولويه (?:منخفضه|قليله)|مش مستعجل|مش مستعجله|براحتي)(?= |$)/u;

/** Drops free-text and numeric fields with no trace in the message. */
export function onlySaid(item: Item, text: string): Item {
  const clean = normalizePhrase(text);
  const numbers = numbersIn(text);
  const out = { ...item };
  for (const key of ['notes', 'description', 'doseNote']) {
    if (typeof out[key] !== 'string' || coverage(out[key], text) < 0.6) delete out[key];
  }
  for (const key of ['remainingDoses', 'totalDoses', 'packSize', 'stripSize', 'refillAlertDays', 'goalCount', 'weeklyGoalSessions']) {
    if (typeof out[key] !== 'number' || !numbers.has(out[key])) delete out[key];
  }
  if ('priority' in out || URGENT.test(clean) || LOW.test(clean)) {
    if (LOW.test(clean)) out.priority = 'low';
    else if (URGENT.test(clean)) out.priority = 'high';
    else if (!/(?:^| )(?:ال)?اولويه(?= |$)/u.test(clean)) delete out.priority;
  }
  if (!/(?:^| )(?:صيام|صايم|الصيام|الفطار|السحور)(?= |$)/u.test(clean)) delete out.fastingPolicy;
  if (!/(?:^| )(?:يتداخل|تداخل|فوق بعض)(?= |$)/u.test(clean)) delete out.allowOverlap;
  if (Array.isArray(out.subtasks)) {
    out.subtasks = out.subtasks.filter((sub: Item) => typeof sub?.title === 'string' && coverage(sub.title, text) >= 0.6)
      .map(({ title, done }: Item) => ({ title, ...(typeof done === 'boolean' ? { done } : {}) }));
    if (!(out.subtasks as unknown[]).length) delete out.subtasks;
  }
  return out;
}

const LEAD = /^(?:(?:لو سمحت|من فضلك|ممكن|هل|عايز|عايزك|عاوز|عاوزك|محتاج|محتاجك|لو تقدر|لو ممكن|تقدر|ينفع|يلا|بقولك|يسطا|ياسطا) )*(?:(?:و|ف)?(?:ا|ت|ن)?(?:ضيف|ضف|اضف|اضيف|سجل|اكتب|اعمل|عمل|حط|احجز|حجز|فكر|ذكر|نبه|صحي)(?:لي|ني|ها|ه)? )(?:(?:ال)?(?:مهمه|تاسك|ميعاد|معاد|موعد|حدث|تذكير|منبه|تنبيه|عاده|نشاط|دوا|دواء|علاج)(?: جديد| جديده)?(?: |$))?(?:(?:اني|ان|اسمها|اسمه|بعنوان) )?/u;
const LIST = /(?:^| )(?:(?:في|ل|علي) )?(?:لل|بال|ال|ل)?(?:قائمه|قايمه|لسته|ليسته) \S+/u;

/** The user's own words for a new item, without the command, the list and the time. */
export function titleFromText(text: string): string {
  const body = cutPhrase(cutPhrase(text.trim().replace(/[.!؟?،,]+$/u, ''), LEAD), LIST);
  return withoutWhen(body).replace(/^ب(?=ال)/u, '').trim();
}

/** Trusts the model's title only when it is made of the user's words, and never leaves the time inside it. */
export function cleanTitle(title: unknown, text: string, focus = text): string {
  const own = titleFromText(focus);
  if (!own && /(?:^| )(?:صحيني|تصحيني|منبه|تنبيه)(?= |$)/u.test(normalizePhrase(text))) return 'منبه';
  if (invalidTitle(own)) return '';
  // With several items the focus is the model's own title, which must also be made of the user's words.
  if (focus !== text && coverage(own, text) < 0.75) return '';
  if (typeof title !== 'string' || !title.trim() || coverage(title, text) < 0.75) return own;
  const words = titleFromText(title);
  return keywords(words).length && !invalidTitle(words) ? words : own;
}

const hour12 = (time: string) => Number(time.slice(0, 2)) % 12;

/** True when every clock time the model wrote is an hour the user said. */
export function timesWereSaid(times: readonly unknown[], text: string): boolean {
  const said = new Set([...numbersIn(text.replace(/:\d{2}/g, ' '))].map((n) => n % 12));
  return times.every((time) => isTime(time) && said.has(hour12(time)));
}

export const validOnly = (item: Item, dates: readonly string[], times: readonly string[]): Item => {
  const out = { ...item };
  for (const key of dates) if (!isDate(out[key])) delete out[key];
  for (const key of times) if (!isTime(out[key])) delete out[key];
  return out;
};

/** Which list the message names: a known one when it matches, otherwise the word the user used. */
export function listInText(text: string, lists: readonly string[]): { name: string; known: boolean } | undefined {
  const clean = normalizePhrase(text);
  const after = /(?:^| )(?:لل|بال|ال|ل)?(?:قائمه|قايمه|لسته|ليسته) (?:مهام )?(?:ال)?(\S+)/u.exec(clean)?.[1];
  if (!after) return undefined;
  const same = (name: string) => normalizePhrase(name).replace(/^ال/u, '').startsWith(after) || coverage(name, after) === 1;
  const known = lists.find(same);
  return { name: known ?? after, known: Boolean(known) };
}

export const recurrenceOf = (when: When) => {
  if (!when.recurrence) return undefined;
  return typeof when.recurrence === 'string'
    ? { freq: when.recurrence, interval: 1 }
    : { freq: 'weekly' as const, interval: 1, byWeekday: [when.recurrence.weekday] };
};
