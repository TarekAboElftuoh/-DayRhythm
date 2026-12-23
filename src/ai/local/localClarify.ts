/** One short question about a missing detail. Every line opens with «محتاج أعرف»: `localFollowUp.ts` looks for it. */
import { normalizePhrase } from '../egyptian/normalize';
import { missingName } from '../router/inquiry';
import { listInText, numbersIn, titleFromText } from './localDetails';
import { coverage } from './localText';
import type { When } from './localWhen';

export const ENTITIES = ['habit', 'task', 'event', 'alarm', 'med', 'water', 'focus', 'activity', 'memory', 'setting'] as const;
export const MISSING = ['name', 'time', 'am_pm', 'date', 'list', 'anchor', 'dose_times', 'duration', 'amount', 'target'] as const;
export interface Clarify { targetEntity: typeof ENTITIES[number]; missingField: typeof MISSING[number] }

const NAMES: Record<Clarify['targetEntity'], string> = {
  habit: 'العادة', task: 'المهمة', event: 'الميعاد', alarm: 'المنبه', med: 'الدوا', water: 'المية',
  focus: 'جلسة التركيز', activity: 'النشاط', memory: 'المعلومة', setting: 'الإعداد',
};

export function renderClarify({ targetEntity, missingField }: Clarify): string {
  const name = NAMES[targetEntity];
  const lines: Record<Clarify['missingField'], string> = {
    name: targetEntity === 'memory' ? 'أفتكر إيه بالظبط' : `اسم ${name} إيه`,
    time: `${name} الساعة كام، الصبح ولا بالليل`,
    am_pm: 'الساعة دي الصبح ولا بالليل',
    date: `${name} يوم إيه`,
    list: 'اسم القائمة إيه بالظبط',
    anchor: 'أربط العادة بإيه؟ مثلًا بعد الفجر ولا بعد ما تصحى',
    dose_times: 'مواعيد كل الجرعات إيه، الصبح ولا بالليل',
    duration: 'المدة كام دقيقة',
    amount: 'العدد كام',
    target: `تقصد إيه بالظبط في ${name}، اكتبلي الاسم زي ما هو في التطبيق`,
  };
  return `محتاج أعرف ${lines[missingField]}؟`;
}

/** The model may only ask about the kinds of item its tools can change. */
const TOOL_ENTITIES: Record<string, ReadonlyArray<Clarify['targetEntity']>> = {
  propose_calendar_actions: ['event'], propose_task_actions: ['task', 'alarm'], propose_habit_actions: ['habit'],
  propose_medication_actions: ['med'], propose_hydration_actions: ['water'], propose_focus_actions: ['focus'],
  propose_creative_actions: ['activity'], propose_memory_actions: ['memory'], propose_alarm_actions: ['alarm'], update_app_settings: ['setting'],
};
export const entitiesFor = (tools: readonly string[]) => [...new Set(tools.flatMap((tool) => TOOL_ENTITIES[tool] ?? []))];

/** What each kind of item cannot do without. A task needs no day, so nobody is asked for one. */
const REQUIRED: Record<Clarify['targetEntity'], ReadonlyArray<Clarify['missingField']>> = {
  habit: ['name', 'anchor', 'target'], task: ['name', 'list', 'am_pm', 'target'], event: ['name', 'time', 'am_pm', 'date', 'target'],
  alarm: ['time', 'am_pm'], med: ['name', 'dose_times', 'am_pm', 'target'], water: ['amount'], focus: ['duration'],
  activity: ['name', 'target'], memory: ['name', 'target'], setting: ['target', 'time', 'am_pm', 'amount'],
};

const words = (list: string) => new RegExp(`(?:^| )(?:و|ف|ب|ل)?(?:ال|لل)?(?:${list})(?= |$)`, 'u');
/** Tasks and appointments are on offer for almost any request, and settings share words like «كوباية», so these need their own word. */
const NAMED: Partial<Record<Clarify['targetEntity'], RegExp>> = {
  event: words('ميعاد|معاد|موعد|مواعيد|اجتماع|ميتنج|مقابله|احجز|احجزلي|تحجز|تحجزلي|حجز|حدث|كشف|دكتور|مكالمه|عزومه|حفله'),
  setting: words('اعدادات|اعداد|وضع|خلي|تخلي|غير|تغير|عدل|تعدل|ظبط|اظبط|اضبط|تظبط|ظبطلي|فعل|تفعل'),
  alarm: words('منبه|تنبيه|صحيني|تصحيني|فكرني|تفكرني|نبهني|تنبهني'),
};
const WAKE = words('صحيني|تصحيني|منبه|تنبيه');
const ADD = /(?:^| )(?:و|ف)?(?:ت|ا)?(?:ضيف|ضف|اضف|اعمل|سجل|احجز|حجز|حط)(?:لي)?(?= |$)/u;
const CLOSE = /(?:^| )(?:و|ف)?(?:ت|ا)?(?:الغي|لغي|احذف|حذف|امسح|مسح|شيل|خلصت|اخدت|خدت|عملت)(?:لي)?(?= |$)/u;
const LISTS = words('قائمه|قايمه|لسته|ليسته');
const MOVES = /(?:^| )(?:و|ف)?ت?(?:انقل|نقل)(?:لي)?(?= |$)/u;
const ONE_CUP = words('كوب|كوبايه|كوبايتين');

export const HABIT_WAKE = /صحيان|استيقاظ|اصحي|الصبح/u;
/** Moments of the day a habit can follow besides a prayer. */
export const namesMoment = (clean: string): boolean => HABIT_WAKE.test(clean) || /نوم|انام|شروق|ضحي|شمس|الظهر|المسا|فاضي|فراغ/u.test(clean);

/** False when the model asks for something the user already said, or that the app does not need. */
export function clarifyIsReal(
  { targetEntity, missingField }: Clarify, text: string, when: When, titles: readonly string[] = [],
): boolean {
  const clean = normalizePhrase(text);
  if (!REQUIRED[targetEntity].includes(missingField) || NAMED[targetEntity]?.test(clean) === false) return false;
  const timed = Boolean(when.time24 || when.anchor || when.spanMin);
  switch (missingField) {
    // "صحيني الساعة 7" needs no name: `cleanTitle` calls it «منبه».
    case 'name': return !WAKE.test(clean) && (Boolean(missingName(text)) || !titleFromText(text));
    case 'time': return !timed && !CLOSE.test(clean);
    case 'dose_times': return !timed && ADD.test(clean);
    case 'am_pm': return Boolean(when.ask);
    // A new appointment with an hour and no day means the next time that hour comes round.
    case 'date': return !when.dateIso && !when.recurrence && !timed && !ADD.test(clean) && !CLOSE.test(clean);
    case 'anchor': return !when.anchor && !namesMoment(clean) && !CLOSE.test(clean);
    case 'list': return LISTS.test(clean) ? !listInText(text, []) : MOVES.test(clean) && !timed && !when.dateIso;
    case 'duration': return !when.spanMin && !numbersIn(text).size;
    case 'amount': return !numbersIn(text).size && !ONE_CUP.test(clean);
    case 'target': return !ADD.test(clean) && !WAKE.test(clean) && !titles.some((title) => coverage(title, text) === 1);
  }
}
