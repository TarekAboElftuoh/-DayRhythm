/** Small Arabic text helpers shared by the local assistant: word matching, phrase cutting, 12h clock and day labels. */
import { formatTime24To12h } from '../../engines/prayerEngine';
import { addDaysIso } from '../../engines/hydration/hydrationDays';
import { normalizeEgyptian, normalizePhrase } from '../egyptian/normalize';

const FILLER = new Set(['في', 'من', 'علي', 'مع', 'الي', 'عن', 'بتاع', 'بتاعت', 'بتاعتي', 'بتاعي', 'دي', 'ده', 'يا', 'اللي', 'و', 'او']);
const bare = (word: string) => word.replace(/^(?:وال|بال|لل|ال)(?=\p{L}{2})/u, '');

/** Comparable words: normalized, without the article or joining words. */
export const keywords = (text: string): string[] =>
  normalizePhrase(text).split(' ').filter((word) => word && !FILLER.has(word)).map(bare);

const sameWord = (a: string, b: string) => a === b
  || (a.length > 3 && b.length > 3 && (a.replace(/^[وبلف]/u, '') === b || b.replace(/^[وبلف]/u, '') === a));

/** Share (0..1) of the words in `phrase` that also appear in `text`. */
export function coverage(phrase: string, text: string): number {
  const wanted = keywords(phrase);
  const given = keywords(text);
  return wanted.length ? wanted.filter((word) => given.some((other) => sameWord(word, other))).length / wanted.length : 0;
}

/** Removes (or replaces) the words a normalized-text pattern matches, keeping the user's own spelling elsewhere. */
export function cutPhrase(raw: string, pattern: RegExp, put = ''): string {
  const words = raw.trim().split(/\s+/);
  const clean = words.map(normalizeEgyptian);
  const match = pattern.exec(clean.join(' '));
  if (!match) return raw.trim();
  const start = match.index + (match[0].startsWith(' ') ? 1 : 0);
  const end = match.index + match[0].length;
  let at = 0;
  const kept = words.flatMap((word, i) => {
    const from = at;
    at += clean[i].length + 1;
    const inside = from < end && from + clean[i].length > start;
    if (!inside) return [word];
    return from <= start && put ? [put] : [];
  });
  return kept.join(' ').trim();
}

/** Digits stay left-to-right; ص/م sits outside them. */
export const clock = (hhmm: string): string => formatTime24To12h(hhmm).replace(/^\d{2}:\d{2}/u, '\u2066$&\u2069');

const DAY_NAME = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

/** «بكرة، الخميس 24 ديسمبر»: the relative word plus the exact day. */
export function dayLabel(dateIso: string, todayIso: string): string {
  const date = new Date(`${dateIso}T12:00:00Z`);
  if (Number.isNaN(date.valueOf())) return dateIso;
  const exact = DAY_NAME.format(date).replace(/،/gu, '');
  const near = dateIso === todayIso ? 'النهارده، ' : dateIso === addDaysIso(todayIso, 1) ? 'بكرة، ' : '';
  return `${near}${exact}${dateIso.slice(0, 4) === todayIso.slice(0, 4) ? '' : ` ${dateIso.slice(0, 4)}`}`;
}

export const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().startsWith(value);
export const isTime = (value: unknown): value is string => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
