/**
 * Tier-1 arguments come only from the user's own words, never from the matched seed:
 * "stop" and "start" embed almost the same. Anything unclear is a miss.
 */
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { egyptianNumber, NUMBER } from '../egyptian/numbers';
import { inquiryReply } from './inquiry';
import { normalizeEgyptian } from '../egyptian/normalize';
import { parseEgyptian, type EgyptianParseContext } from '../egyptian/parse';
import type { AiRuntimeState } from '../../types/rhythm/aiActions';
import type { LearnedCommand } from '../memory/aliasStore';

export interface SlotContext extends EgyptianParseContext {
  runtime?: AiRuntimeState;
}

const START = /^(?:(?:دلوقتي|يلا) )?(?:ابدا|شغل|فعل|افتح|ebda2|start|sha8al|shagal)(?: |$)/u;
const STOP = /(?:^| )(?:وقف|اوقف|اقفل|اطفي|طفي|سكت|اسكت|الغي|wa2af|stop|off)(?: |$)/u;
const PAUSE = /(?:^| )(?:وقف|اوقف|pause)(?: |$)/u;
const RESUME = /(?:^| )(?:كمل|استانف|kammel|resume)(?: |$)/u;
const EXTEND = /(?:^| )(?:زود|زودني|مد|extend)(?: |$)/u;
const FINISH = /(?:^| )(?:انهي|خلص|خلصت|finish)(?: |$)/u;
const SNOOZE = /(?:^| )(?:اجل|اجله|اجلها|غفوه|snooze)(?: |$)/u;
const FOCUS = /(?:^| )(?:ال)?(?:تركيز|تايمر|focus|timer)(?: |$)|(?:^| )el focus(?: |$)/u;
const ALERT = /(?:^| )(?:ال)?(?:منبه|تنبيه|منبهات|تنبيهات|alarm)(?: |$)/u;
const SHIELD = /(?:^| )(?:ال)?(?:درع|shield)(?: |$)/u;
const WATER = /(?:^| )(?:ال)?(?:كوب|كوبايه|كوبايات|kobayat|ميه|مياه|مايه)(?: |$)/u;
export const NEGATION = /(?:^| )(?:مش|بلاش|ما|mesh|msh)(?: |$)|(?:^| )م\S{2,}ش(?: |$)|(?:^| )لا ت/u;
const QUESTION = /[?؟]|(?:^| )(?:هل|ولا|wala|ايه|eh|كام|kam|ليه|ازاي|مين|امتي)(?: |$)/u;
const COMPOUND = /(?:^| )(?:وبعدين|وكمان|وبعدها|بعدين|لو|لكن)(?: |$)|[؛\n]/u;

const found = (tool: string, listKey: string, item: Record<string, unknown>): LearnedCommand =>
  ({ tool, args: { [listKey]: [item] } });

/** Minutes the user actually said; "ربع ساعة", "عشر دقايق", "50 دقيقة". */
function minutesIn(text: string): number | undefined {
  if (/(?:^| )(?:ربع|رب3) ساعه/u.test(text)) return 15;
  if (/(?:^| )نص ساعه/u.test(text)) return 30;
  const match = new RegExp(`(?:^| )(${NUMBER}|عشر|خمس) (?:دقيقه|دقايق|د)(?: |$)`, 'u').exec(text)
    ?? /(?:^| )(\d{1,3})(?: |$)/u.exec(text);
  if (match) return match[1] === 'عشر' ? 10 : match[1] === 'خمس' ? 5 : egyptianNumber(match[1]);
  return /(?:^| )ساعتين(?: |$)/u.test(text) ? 120 : /(?:^| )ساعه(?: |$)/u.test(text) ? 60 : undefined;
}

function writeCommand(tool: string, text: string, runtime: AiRuntimeState | undefined): LearnedCommand | undefined {
  const minutes = minutesIn(text);
  if (tool === 'propose_hydration_actions') {
    if (/(?:^| )(?:رجع|شيل|الغي|امسح) اخر (?:كوب|كوبايه)(?: |$)/u.test(text)) return found(tool, 'hydrationActions', { operation: 'undo_last' });
    const cups = new RegExp(`(?:^| )(?:شربت|سجل|ضيف|زود) (${NUMBER}) `, 'u').exec(text)?.[1];
    return cups && WATER.test(text) ? found(tool, 'hydrationActions', { operation: 'add_cups', cups: egyptianNumber(cups) }) : undefined;
  }
  if (tool === 'propose_focus_actions') {
    const session = runtime?.pomodoro;
    const open = Boolean(session && (session.isRunning || session.focusSession?.phase === 'paused'));
    const focus = (operation: string, extra: object = {}) => found(tool, 'focusActions', { operation, ...extra });
    if (open && EXTEND.test(text) && minutes === 5) return focus('extend5');
    if (START.test(text) && FOCUS.test(text)) return minutes ? focus('start', { minutes }) : undefined;
    if (!open) return undefined;
    if (RESUME.test(text)) return FOCUS.test(text) ? focus('resume') : undefined;
    if (PAUSE.test(text)) return FOCUS.test(text) ? focus('pause') : undefined;
    return FINISH.test(text) && FOCUS.test(text) ? focus('finish') : undefined;
  }
  if (tool === 'propose_alarm_actions') {
    const occurrenceKey = runtime?.activeAlert?.occurrenceKey;
    if (!occurrenceKey) return undefined;
    const alarm = (operation: string, extra: object = {}) => found(tool, 'alarmActions', { operation, ...extra });
    if (/(?:^| )كل (?:ال)?(?:منبهات|تنبيهات)(?: |$)/u.test(text)) return STOP.test(text) ? alarm('dismiss_all') : undefined;
    if (SNOOZE.test(text)) return minutes ? alarm('snooze_active', { occurrenceKey, minutes }) : undefined;
    return STOP.test(text) && ALERT.test(text) ? alarm('dismiss_active', { occurrenceKey }) : undefined;
  }
  if (tool === 'propose_shield_actions' && SHIELD.test(text)) {
    const shield = (operation: string, extra: object = {}) => found(tool, 'shieldActions', { operation, ...extra });
    if (STOP.test(text)) return minutes ? shield('snooze', { minutes }) : shield('disable');
    return START.test(text) && !minutes ? shield('enable') : undefined;
  }
  return undefined;
}

export function buildSlots(tool: string, raw: string, context: SlotContext): LearnedCommand | undefined {
  const text = normalizeEgyptian(raw).replace(/[.!،]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (text.length > 80 || NEGATION.test(text) || COMPOUND.test(text) || inquiryReply(raw)) return undefined;
  const parsed = parseEgyptian(raw, context);
  if (parsed.ambiguous.length) return undefined;
  if (tool === 'get_day') {
    // "عندي مكالمة" is a new event, not a question about the day.
    return /(?:^| )(?:(?:عندي|3andi) (?:ايه|eh)|جدول|جدولي|مواعيد|مواعيدي)(?: |$)/u.test(text)
      ? { tool, args: { dateIso: parsed.dateIso ?? getDateIsoInTimeZone(context.timeZone, new Date(context.nowMs)) } }
      : undefined;
  }
  if (tool === 'get_history') {
    const days = /(?:^| )(?:اخر )?اسبوع(?: |$)/u.test(text) ? 7 : Number(/(?:^| )(\d{1,2}) (?:يوم|ايام)/u.exec(text)?.[1]);
    return WATER.test(text) && days >= 1 && days <= 31 ? { tool, args: { metric: 'water', rangeDays: days } } : undefined;
  }
  // A question never writes.
  return QUESTION.test(text) ? undefined : writeCommand(tool, text, context.runtime);
}
