/** Recognizes read-only questions about the user's own data, so they are answered from live state and not guessed. */
import { normalizePhrase } from '../egyptian/normalize';
import { inquiryReply } from '../router/inquiry';
import { listInText } from './localDetails';
import { listNames, type LocalState } from './liveState';
import { coverage } from './localText';
import { COMMAND, DO_IT } from './localVerbs';
import { readWhen } from './localWhen';

export type ReadTopic = 'day' | 'events' | 'tasks' | 'habits' | 'meds' | 'water' | 'focus' | 'prayers' | 'alert' | 'shield';
export interface ReadQuestion { topics: ReadTopic[]; dateIso: string; list?: string; anyDate: boolean; open?: boolean }

const words = (list: string) => new RegExp(`(?:^| )(?:و|ف|ب|ل)?(?:ال|لل)?(?:${list})(?= |$)`, 'u');
const ASKS = /(?:^| )(?:ايه|اي|كام|امتي|هل|فين|وريني|ورايا|اعرض|اعرضلي|قولي|قوللي|عرفني|مين|شوف|show|what|when)(?= |$)/u;
/** Advice, reasons and commands go to the model. */
const ADVICE = /(?:^| )(?:ازاي|ليه|لو|احسن|افضل|انسب|تنصح|تنصحني|نصيحه|رايك|اقترح|تقترح|يعني|معني|ينفع|المفروض)(?= |$)/u;
const isRead = (clean: string) => !ADVICE.test(clean) && !DO_IT.test(clean) && !COMMAND.test(clean);

const TOPICS: ReadonlyArray<[ReadTopic, RegExp]> = [
  ['tasks', words('مهمه|مهام|مهامي|تاسك|تاسكات|قايمه|قائمه|لسته|ليسته')],
  ['habits', words('عاده|عادات|عاداتي')],
  ['meds', words('دوا|دواء|دوايا|ادويه|ادويتي|علاجي|جرعه|جرعات|جرعاتي|جرعتي|فيتامينات|مكملات')],
  ['water', words('ميه|مياه|مايه|كوبايه|كوبايات|كوب|اكواب')],
  ['focus', words('تركيز|تايمر|بومودورو')],
  ['alert', words('تنبيه|منبه')],
  ['shield', words('درع|shield')],
  ['events', words('ميعاد|معاد|موعد|مواعيد|مواعيدي|اجتماع|اجتماعات|ميتنج|تقويم')],
];
const PRAYERS = words('فجر|شروق|ضهر|ظهر|عصر|مغرب|عشا|عشاء');
const PRAYER_WORD = words('صلاه|صلوات|اذان|مواقيت');
const DAY = /(?:^| )(?:ورايا|جدولي|جدول|يومي|برنامجي)(?= |$)|(?:^| )(?:عندي|فاضل|باقي) (?:(?:شغل|حاجات|حاجه|التزامات) )?(?:ايه|اي)(?= |$)|(?:^| )(?:ايه|اي) (?:اللي )?(?:عندي|فاضل|باقي)(?: (?:النهارده|بكره|اليوم)|$)/u;
const OPEN = /(?:^| )(?:فاضل|فاضله|باقي|باقيه|لسه|ناقص|متاخر|متاخره)(?= |$)/u;

export function matchReadQuestion(text: string, state: LocalState, nowMs: number): ReadQuestion | undefined {
  if (inquiryReply(text)) return undefined;
  const clean = normalizePhrase(text);
  if (clean.length > 90 || !(ASKS.test(clean) || /[?؟]/u.test(text)) || !isRead(clean)) return undefined;
  const topics = TOPICS.filter(([, pattern]) => pattern.test(clean)).map(([topic]) => topic);
  if (!topics.includes('meds') && state.medications.some((med) => coverage(med.name, text) >= 0.6)) topics.push('meds');
  const asksPrayer = PRAYER_WORD.test(clean) || (PRAYERS.test(clean) && /(?:^| )(?:امتي|الساعه|كام)(?= |$)/u.test(clean));
  if (!topics.length && asksPrayer) topics.push('prayers');
  if (!topics.length && DAY.test(clean)) topics.push('day');
  if (!topics.length) return undefined;
  const when = readWhen(text, state, nowMs);
  // "اجتماع ... الساعة 5" with a clock time is usually an appointment being told, not a question.
  if (when.time24 && !asksPrayer) return undefined;
  const list = listInText(text, listNames(state));
  return {
    topics, dateIso: when.dateIso ?? when.todayIso, anyDate: !when.dateIso, open: OPEN.test(clean),
    ...(list ? { list: list.name } : {}),
  };
}
