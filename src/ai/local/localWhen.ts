/**
 * Dates, times and durations read from the user's own words. The small model often drops or shifts them,
 * so these values win over the model's.
 */
import { addDaysIso } from '../../engines/hydration/hydrationDays';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone, formatMinutes24h } from '../../engines/prayerEngine';
import { DATE, RECURRENCE } from '../egyptian/dates';
import { normalizeEgyptian } from '../egyptian/normalize';
import { egyptianNumber, NUMBER } from '../egyptian/numbers';
import { parseEgyptian, type EgyptianParse } from '../egyptian/parse';
import { PRAYER } from '../egyptian/prayerRefs';
import { CLOCK, DURATION, RELATIVE_TIME, SPAN, spanMinutes } from '../egyptian/times';
import type { GeminiDayState } from '../localReadState';
import { cutPhrase, dayLabel, isDate } from './localText';

export interface When {
  todayIso: string;
  dateIso?: string;
  time24?: string;
  spanMin?: number;
  anchor?: EgyptianParse['prayerAnchor'];
  recurrence?: EgyptianParse['recurrence'];
  /** The words mention a day or an hour, even when they could not be read exactly. */
  hintsDate: boolean;
  hintsTime: boolean;
  /** Two times or two days: the model's own reading is kept. */
  conflict: boolean;
  /** Set when a guess would be unsafe; the user is asked instead. */
  ask?: string;
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو', 'يوليو', 'اغسطس', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر'];
const DAY_MONTH = new RegExp(`(?:^| )(?:يوم )?(\\d{1,2}) (?:شهر )?(${MONTHS.join('|')})(?: (\\d{4}))?(?= |$)`, 'u');
const SLASH = /(?:^| )(?:يوم )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?= |$)/u;
const IN_DAYS = new RegExp(`(?:^| )(?:بعد|كمان) (?:(يومين)|(اسبوع)|(اسبوعين)|(${NUMBER}) (?:ايام|يوم))(?= |$)`, 'u');
const NEXT_WEEK = /(?:^| )(?:ال)?اسبوع (?:الجاي|القادم)(?= |$)/u;
const FOR_DAY = /(^| )(ل|لل)((?:بكره|بكرا|بعد بكره|النهارده|يوم)(?= |$)|(?:حد|احد|اتنين|اثنين|تلات|ثلاثاء|اربع|اربعاء|خميس|جمعه|سبت)(?= |$))/gu;
const DATE_HINT = new RegExp(`(?:^| )(?:يوم|ايام|بكره|بكرا|غدا|اسبوع|الاسبوع|شهر|الشهر|الجاي|${MONTHS.join('|')})(?= |$)`, 'u');
const TIME_HINT = /(?:^| )(?:الساعه|ساعه|الصبح|صباحا|الضهر|الظهر|العصر|المغرب|العشا|العشاء|الفجر|بليل|بالليل|مساء)(?= |$)|\d{1,2}:\d{2}/u;
const LOOSE_SPAN = new RegExp(`(?:^| )${SPAN}(?= |$)`, 'u');

function absoluteDate(clean: string, today: string): { iso: string; pattern: RegExp } | undefined {
  const inDays = IN_DAYS.exec(clean);
  if (inDays) {
    const days = inDays[1] ? 2 : inDays[2] ? 7 : inDays[3] ? 14 : egyptianNumber(inDays[4]);
    return { iso: addDaysIso(today, days), pattern: IN_DAYS };
  }
  if (NEXT_WEEK.test(clean) && !DATE.test(clean)) return { iso: addDaysIso(today, 7), pattern: NEXT_WEEK };
  const named = DAY_MONTH.exec(clean);
  const match = named ?? SLASH.exec(clean);
  if (!match) return undefined;
  const month = named ? MONTHS.indexOf(match[2]) + 1 : Number(match[2]);
  const iso = (year: number) => `${year}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  const year = Number(match[3] ?? today.slice(0, 4));
  const date = !match[3] && iso(year) < today ? iso(year + 1) : iso(year);
  return isDate(date) ? { iso: date, pattern: named ? DAY_MONTH : SLASH } : undefined;
}

export function readWhen(text: string, state: { timeZone: string; day?: GeminiDayState }, nowMs: number): When {
  const now = new Date(nowMs);
  const todayIso = getDateIsoInTimeZone(state.timeZone, now);
  const clean = normalizeEgyptian(text).replace(/[،,؛!؟?]+/gu, ' ')
    // "للساعة 2" and "على الساعة 2" are the same hour as "الساعة 2".
    .replace(/(^| )(?:لل|بال|ل)ساعه(?= )/gu, '$1الساعه')
    // "لبكرة", "ليوم الخميس" and "للخميس" name the day itself.
    .replace(FOR_DAY, (_, gap: string, to: string, name: string) => `${gap}${to === 'لل' ? 'ال' : ''}${name}`).replace(/\s+/g, ' ').trim();
  const absolute = absoluteDate(clean, todayIso);
  const rewritten = absolute ? clean.replace(absolute.pattern, ` ${absolute.iso}`).trim() : clean;
  const { day } = state;
  const parsed = parseEgyptian(rewritten, {
    nowMs, timeZone: state.timeZone, prayers: day?.prayers,
    waking: day?.plan ? { start: day.plan.dayStartMin, end: day.plan.bedtimeMin } : undefined,
  });
  const span = LOOSE_SPAN.exec(parsed.rest)?.groups;
  const when: When = {
    todayIso, dateIso: parsed.dateIso, time24: parsed.time24, anchor: parsed.prayerAnchor, recurrence: parsed.recurrence,
    spanMin: parsed.durationMin ?? (span ? spanMinutes(span) : undefined),
    hintsDate: Boolean(parsed.dateIso) || DATE_HINT.test(clean),
    hintsTime: Boolean(parsed.time24 || parsed.prayerAnchor) || TIME_HINT.test(clean),
    conflict: parsed.ambiguous.includes('conflict'),
  };
  if (parsed.startInMinutes !== undefined && !when.conflict) {
    const at = new Date(nowMs + parsed.startInMinutes * 60_000);
    when.dateIso = getDateIsoInTimeZone(state.timeZone, at);
    when.time24 = formatMinutes24h(getNowMinutesInTimeZone(state.timeZone, at));
    when.hintsDate = when.hintsTime = true;
  }
  if (when.conflict) return when;
  if (parsed.ambiguous.includes('date')) {
    when.ask = `قصدك ${dayLabel(todayIso, todayIso)} ولا ${dayLabel(addDaysIso(todayIso, 1), todayIso)}؟`;
  } else if (parsed.ambiguous.includes('time')) {
    const said = CLOCK.exec(rewritten)?.[0].trim() ?? 'الساعة دي';
    when.ask = `${said.replace(/^(?:ال)?ساعه/u, 'الساعة')} الصبح ولا بالليل؟`;
  }
  return when;
}

/** The next time this hour comes round: today, or tomorrow once it has passed. */
export function nextDateFor(time24: string, state: { timeZone: string }, nowMs: number): string {
  const now = new Date(nowMs);
  const today = getDateIsoInTimeZone(state.timeZone, now);
  const [h, m] = time24.split(':').map(Number);
  return h * 60 + m > getNowMinutesInTimeZone(state.timeZone, now) ? today : addDaysIso(today, 1);
}

export function nextWeekday(today: string, weekday: number): string {
  return addDaysIso(today, (7 + weekday - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7);
}

const WHEN_PHRASES = [/(?:^| )ل(?:بكره|بكرا|بعد بكره|النهارده)(?= |$)/u, IN_DAYS, DAY_MONTH, SLASH, NEXT_WEEK, PRAYER, RECURRENCE, RELATIVE_TIME, DURATION, DATE, CLOCK];

/** "أكلم أحمد بكرة الساعة 5" → "أكلم أحمد". A title made only of time words is left alone. */
export function withoutWhen(raw: string): string {
  const title = WHEN_PHRASES.reduce((text, pattern) => cutPhrase(text, pattern), raw);
  return title.replace(/^[\s،,.:-]+|[\s،,.:-]+$/gu, '') || raw.trim();
}

const PERIOD_ONLY = /^(?:(?:لا|قصدي) )?(الصبح|صباحا|بالليل|بليل|مساء|العصر|الضهر|الظهر|المغرب|الفجر)$/u;

/** Adds the answer to a clarifying question ("بالليل", "الخميس", "الساعة 6") to the request it belongs to. */
export function joinAnswer(request: string, answer: string): string {
  const clean = normalizeEgyptian(answer).replace(/[.!؟?،,]+/gu, '').trim();
  const period = PERIOD_ONLY.exec(clean)?.[1];
  const said = CLOCK.exec(normalizeEgyptian(request));
  if (period && said) return cutPhrase(request, CLOCK, `${said[0].trim()} ${period}`);
  let base = request;
  if (DATE.test(clean)) base = cutPhrase(base, DATE);
  if (CLOCK.test(clean)) base = cutPhrase(cutPhrase(base, CLOCK), /(?:^| )(?:لل|بال|ل)ساعه(?= |$)/u);
  return `${base} ${answer.replace(/^\s*(?:لا|لأ|قصدي|خليها|خليه|غيرها)(?:\s+(?:على|علي|ل))?\s+/u, '')}`.trim();
}
