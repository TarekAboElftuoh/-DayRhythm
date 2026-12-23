/** One short question about a missing detail. Every line opens with «محتاج أعرف»: `localFollowUp.ts` looks for it. */
import { missingName } from '../router/inquiry';
import { numbersIn, titleFromText } from './localDetails';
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

/** What each kind of item cannot do without. A task needs no day, so nobody is asked for one. */
const REQUIRED: Record<Clarify['targetEntity'], ReadonlyArray<Clarify['missingField']>> = {
  habit: ['name', 'anchor', 'target'], task: ['name', 'list', 'am_pm', 'target'], event: ['name', 'time', 'am_pm', 'date', 'target'],
  alarm: ['time', 'am_pm'], med: ['name', 'dose_times', 'am_pm', 'target'], water: ['amount'], focus: ['duration'],
  activity: ['name', 'target'], memory: ['name', 'target'], setting: ['target', 'time', 'am_pm', 'amount'],
};

/** False when the model asks for something the user already said, or that the app does not need. */
export function clarifyIsReal({ targetEntity, missingField }: Clarify, text: string, when: When): boolean {
  if (!REQUIRED[targetEntity].includes(missingField)) return false;
  const timed = Boolean(when.time24 || when.anchor);
  if (missingField === 'name') return Boolean(missingName(text)) || !titleFromText(text);
  if (missingField === 'time' || missingField === 'dose_times') return !timed;
  if (missingField === 'am_pm') return Boolean(when.ask);
  if (missingField === 'date') return !when.dateIso && !when.recurrence;
  if (missingField === 'anchor') return !when.anchor;
  if (missingField === 'duration') return !when.spanMin;
  if (missingField === 'amount') return !numbersIn(text).size;
  return true;
}
