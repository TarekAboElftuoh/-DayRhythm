import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { addDaysIso } from '../../engines/hydration/hydrationDays';
import { egyptianNumber } from '../egyptian/numbers';
import { normalizeEgyptian } from '../egyptian/normalize';
import { parseEgyptian, type EgyptianParseContext } from '../egyptian/parse';
import { CLOCK, DURATION, clockTime, spanMinutes } from '../egyptian/times';
import { sanitizeFocusAction } from '../actions/focus';
import type { TierZeroMatch } from './commandPatterns';

const TODAY = /^(?:ايه اللي ورايا|عندي ايه|eh ell?[iy] waraya|3and[yi] eh) (?:النهارده|اليوم|el-naharda)$/u;
const REMAINING = /^(?:باقي ايه|فاضل ايه|ba2i eh|fadel eh) (?:النهارده|اليوم|el-naharda)$/u;
const ALARM = /^(?:(?:صحيني|sa77?(?:e|ee|i)ni)(?: (?:الساعه|ساعه))?|(?:اضبط|اظبط|حط|ezbat|ezbot|zab?bat|7ot) (?:منبه|monabeh|alarm)(?: (?:الساعه|ساعه))?) (.+)$/u;
const FOCUS = /^(?:(?:ابدا|ابدء|ابتدي|ebda2) (?:جلسه |galsa )?(?:تركيز|tarkeez|focus)|(?:جلسه|galsa) (?:تركيز|tarkeez|focus)) (?:لمده |modet )?(.+)$/u;

const TASK_QUESTION = /(?:^| )(?:هل|ممكن|ينفع|ايه|ازاي|ليه|امتي|كام|مين|صح|eh|momken|ezay|leh|emta|kam|meen|sa7)(?= |$)/u;
const TASK_CONVERSATION = /(?:^| )(?:و?انا|و?انت|انتي|عايز(?:ك|ني)?|عاوز(?:ك|ني)?|عشان|علشان|تقريبا|معرفش|مش|بلاش|لا|mesh|msh|ana|enta|3ayez|3ayz|3ashan|please)(?= |$)|(?:^| )م[\p{L}]{2,}ش(?= |$)/u;
const TASK_JOIN = /(?:^| )(?:بعدين|وبعدين|وبعدها|وكمان|ثم|او|aw|ba3den|and|then|w|و)(?= |$)|(?:^| )و(?:ضيف|اضف|احذف|امسح|الغي|شغل|اقفل|سجل|اعمل|اكتب|غير|حط|اضبط|اظبط|صحيني|ابدا|فكرني|كلم|هات|اشتري|اشتريلي|راجع|ادفع|نضف|حجز|شراء|مراجعه|دفع|تنظيف|اتصل)(?= |$)/u;
const VAGUE_TITLE = /^(?:جديده|جديد|تانيه|مهمه|حاجه|اي حاجه|دي|ده|كده|لي|ليها|اسمها|بعنوان|gedida|gedeeda|7aga|keda|deh)$/u;
const REMINDER_TIMING = /(?:^| )(?:الساعه|ساعه|ميعاد|بكره|بكرا|النهارده|اليوم|غدا|بعد|قبل|كمان|دلوقتي|يوم|لمده|يوميا|اسبوعيا)(?= |$)|\d{1,2}:\d{2}/u;

export function isQuickTaskTitle(raw: string): boolean {
  const title = normalizeEgyptian(raw);
  return /^(?=.*\p{L})[\p{L}\p{N}][\p{L}\p{N} '-]*$/u.test(title) &&
    !TASK_QUESTION.test(title) && !TASK_CONVERSATION.test(title) && !TASK_JOIN.test(title) && !VAGUE_TITLE.test(title);
}

function reminderTitle(text: string, context: EgyptianParseContext): string | undefined {
  const match = /^(\S+) +(.+)$/u.exec(text.trim());
  if (!match || !/^(?:فكرني|fakk?[ae]rn[yi])$/u.test(normalizeEgyptian(match[1]))) return undefined;
  const title = /^(?:ب(?:ـ+ *| +|(?=ال|شراء|دفع|تجديد|مراجع|تسليم|فاتور))|[bB][ -]+)(.+)$/u.exec(match[2])?.[1].replace(/[.!]+$/u, '').trim();
  if (!title || !isQuickTaskTitle(title)) return undefined;
  const normalized = normalizeEgyptian(title);
  if (REMINDER_TIMING.test(normalized) || /^(?:اللي|ده|دي|دا|elly)(?= |$)/u.test(normalized)) return undefined;
  // Quick capture keeps the title verbatim. Scheduling details need their own command.
  return parseEgyptian(title, context).rest === normalized ? title : undefined;
}

function alarmAt(slot: string, context: EgyptianParseContext): TierZeroMatch | undefined {
  const time = `الساعه ${slot
    .replace(/(?:^| )(?:el ?sob7|el ?sobh|sob7|sobh)$/u, ' الصبح')
    .replace(/(?:^| )(?:bel ?leil|bel ?lil|el leil)$/u, ' بالليل')
    .replace(/ (?:w|we) (?=نص|ربع)/u, ' و')}`;
  const match = CLOCK.exec(time);
  if (!match?.groups || match[0] !== time) return undefined;
  const { hour, minute, period, fraction } = match.groups;
  if (/^\d{3,}$/u.test(hour) || (minute !== undefined && fraction)) return undefined;
  const hours = egyptianNumber(hour);
  if (!period && hours >= 1 && hours <= 12 && (!minute || !/^\d{2}$/u.test(hour))) {
    return clockTime({ ...match.groups, period: 'am' }, { start: 0, end: 1440 })
      ? { kind: 'ask', text: 'الساعة دي الصبح ولا بالليل؟' }
      : undefined;
  }
  const scheduledTime = clockTime(match.groups, { start: 0, end: 1440 });
  if (!scheduledTime) return undefined;
  const now = new Date(context.nowMs);
  const today = getDateIsoInTimeZone(context.timeZone, now);
  const [h, m] = scheduledTime.split(':').map(Number);
  const scheduledDate = h * 60 + m > getNowMinutesInTimeZone(context.timeZone, now) ? today : addDaysIso(today, 1);
  // Timed day tasks already use the app's alarm scheduler and confirmation flow.
  return { kind: 'command', command: { tool: 'propose_task_actions', args: { operation: 'create', title: 'منبه', scheduledDate, scheduledTime } } };
}

export function matchDailyCommands(text: string, clean: string, context: EgyptianParseContext): TierZeroMatch | undefined {
  const remaining = REMAINING.test(clean);
  if (remaining || TODAY.test(clean)) {
    const now = new Date(context.nowMs);
    const dateIso = getDateIsoInTimeZone(context.timeZone, now);
    const after = remaining ? { afterMin: getNowMinutesInTimeZone(context.timeZone, now) } : {};
    return { kind: 'command', command: { tool: 'get_day', args: { dateIso, view: 'agenda', ...after } } };
  }
  if (/[?؟]/u.test(text)) return undefined;
  const alarm = ALARM.exec(clean);
  if (alarm) return alarmAt(alarm[1], context);
  const focus = FOCUS.exec(clean);
  if (focus) {
    const duration = `لمده ${focus[1].replace(/^(خمس|عشر)(?= د)/u, '$1ه')}`;
    const match = DURATION.exec(duration);
    if (!match?.groups || match[0] !== duration || match.groups.extra) return undefined;
    const action = sanitizeFocusAction({ operation: 'start', minutes: spanMinutes(match.groups) });
    if (action) return { kind: 'command', command: { tool: 'propose_focus_actions', args: { focusActions: [action] } } };
    return undefined;
  }
  const title = reminderTitle(text, context);
  if (title) return { kind: 'command', command: { tool: 'propose_task_actions', args: { operation: 'create', title } } };
}
