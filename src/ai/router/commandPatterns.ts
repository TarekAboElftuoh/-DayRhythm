import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { normalizeEgyptian } from '../egyptian/normalize';
import { parseEgyptian, type EgyptianParseContext } from '../egyptian/parse';
import { nextDateFor, nextWeekday } from '../local/localWhen';
import type { LearnedCommand } from '../memory/aliasStore';
import { inquiryReply } from './inquiry';
import { asksForHelp } from './appHelp';
import { isQuickTaskTitle, matchDailyCommands } from './dailyCommandPatterns';
import { greetBack } from './greetings';

export type TierZeroMatch =
  | { kind: 'command'; command: LearnedCommand; aliasId?: string }
  | { kind: 'ask'; text: string }
  | { kind: 'miss' };

const WATER = /^(?:شربت|سجلت?|حسب لي|ضيف|زود|عد) (?:(?:كوب|كوبايه) (?:ميه|مياه|مايه|ماء)|كوبايه)$/u;
const DAY = /^(?:(?:اعرض|وريني) )?(?:جدولي|جدول|مواعيدي)$/u;
const TASK_HEAD = /^(?:ضيف|اضف|اكتب|اعمل|سجل|ekteb|ektob) مهمه(?= |$)/u;
const COMPLEX = /(?:^| )(?:وبعدين|وكمان|ولا|بس|لو|لكن|من غير|ما عدا|بدل|مش|ومت|وبعدها|اولويه|قبل ما|الا لو)(?: |$)|[؛\n]/u;
const UNSUPPORTED_TASK_DETAIL = /(?:^| )(?:(?:ال|لل|ل)?(?:قائمه|قايمه|لسته|ليسته)|كل|يوم|الجاي|(?:ال)?(?:اسبوع|شهر)|قبل|بعد|الساعه|لمده|كمان|اخر معاد|الاولويه|ابتداء من)(?: |$)/u;
export const EXTRA_ACTION = /(?:^|[ ،,])و ?(?:ضيف|اضف|احذف|امسح|الغي|شغل|اقفل|سجل|اعمل|اكتب|غير)(?: |$)/u;

const found = (tool: string, args: LearnedCommand['args']): TierZeroMatch => ({ kind: 'command', command: { tool, args } });

function rawTaskTitle(text: string, title: string): string | undefined {
  const words = text.trim().split(/\s+/);
  for (let from = 2; from <= 4 && from < words.length; from++) {
    for (let end = from + 1; end <= words.length; end++) {
      const raw = words.slice(from, end).join(' ').replace(/[،,.!?؟]+$/u, '');
      if (normalizeEgyptian(raw) === title) return raw;
    }
  }
  return undefined;
}

export function matchCommandPatterns(text: string, context: EgyptianParseContext): TierZeroMatch {
  const clean = normalizeEgyptian(text).replace(/[.!،؟?]+$/u, '').trim();
  const answer = inquiryReply(text);
  if (answer) return { kind: 'ask', text: answer };
  if (asksForHelp(text)) return found('app_help', {});
  const greeting = greetBack(text, context.nowMs);
  if (greeting) return found('greeting', { text: greeting });
  if (WATER.test(clean)) return found('propose_hydration_actions', { operation: 'add_cups', cups: 1 });
  if (text.length > 240 || COMPLEX.test(clean) || EXTRA_ACTION.test(clean) || /[\r\n]/u.test(text)) return { kind: 'miss' };
  const daily = matchDailyCommands(text, clean, context);
  if (daily) return daily;
  const taskRequested = TASK_HEAD.test(clean);
  if (taskRequested && /[?؟،,؛]/u.test(text)) return { kind: 'miss' };
  const parsed = parseEgyptian(text, context);
  const taskHead = taskRequested && TASK_HEAD.exec(parsed.rest)?.[0];
  const title = taskHead && parsed.rest.slice(taskHead.length).trim().replace(/^جديده /u, '');
  const rawTitle = title && isQuickTaskTitle(title) && !UNSUPPORTED_TASK_DETAIL.test(title) && rawTaskTitle(text, title);
  const readDay = DAY.test(parsed.rest) && !parsed.time24 && !parsed.prayerAnchor && !parsed.recurrence &&
    parsed.durationMin === undefined && parsed.startInMinutes === undefined;
  if ((readDay || rawTitle) && parsed.ambiguous.length) {
    return { kind: 'ask', text: 'ممكن تحدد اليوم والساعة؟ لو قصدك ساعة معيّنة، قول الصبح أو بالليل.' };
  }
  const history = /^وريني سجل الميه اخر (\d+) يوم$/u.exec(clean);
  if (history && Number(history[1]) >= 1 && Number(history[1]) <= 31) {
    return found('get_history', { metric: 'water', rangeDays: Number(history[1]) });
  }
  const memory = /^دور في ذاكرتي علي (.{2,80})$/u.exec(clean);
  if (memory) return found('search_memory', { query: memory[1] });
  if (readDay) return found('get_day', { dateIso: parsed.dateIso ?? getDateIsoInTimeZone(context.timeZone, new Date(context.nowMs)) });
  if (rawTitle && parsed.startInMinutes === undefined) {
    const today = getDateIsoInTimeZone(context.timeZone, new Date(context.nowMs));
    const anchor = parsed.prayerAnchor;
    if (anchor && (anchor.prayer === 'sunrise' || anchor.prayer === 'jumuah' || anchor.relation === 'at')) return { kind: 'miss' };
    const recurrence = parsed.recurrence;
    // A clock time or a weekday with no named day means the next one, and the card must show which day that is.
    const dateIso = parsed.dateIso ?? (typeof recurrence === 'object' ? nextWeekday(today, recurrence.weekday)
      : parsed.time24 ? nextDateFor(parsed.time24, context, context.nowMs) : undefined);
    return found('propose_task_actions', {
      operation: 'create', title: rawTitle,
      ...(dateIso ? { scheduledDate: dateIso } : {}),
      ...(parsed.time24 ? { scheduledTime: parsed.time24 } : {}),
      ...(parsed.durationMin ? { durationMin: parsed.durationMin } : {}),
      ...(anchor ? { prayerAnchor: { ref: anchor.prayer, edge: anchor.relation, offsetMin: anchor.offsetMinutes ?? 0 } } : {}),
      ...(recurrence ? { recurrence: typeof recurrence === 'string' ? { freq: recurrence } : { freq: 'weekly', byWeekday: [recurrence.weekday] } } : {}),
    });
  }
  return { kind: 'miss' };
}
