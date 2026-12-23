import { addDaysIso } from '../../engines/hydration/hydrationDays';

const DAYS = ['الاحد', 'الاتنين', 'التلات', 'الاربع', 'الخميس', 'الجمعه', 'السبت'];
const WEEKDAYS: Record<string, string> = {
  الاثنين: 'الاتنين', الثلاثاء: 'التلات', الاربعاء: 'الاربع', الاربعا: 'الاربع', التلاتاء: 'التلات',
};
/** "الحد" also means "the limit", so it only counts after "يوم" or "كل". */
const dayName = (name: string): string => name === 'الحد' ? 'الاحد' : WEEKDAYS[name] ?? name;
const weekday = [...DAYS, ...Object.keys(WEEKDAYS)].join('|');
export const DATE = new RegExp(`(?:^| )(?<date>بعد (?:بكره|بكرا|غد)|(?:يوم الحد|(?:يوم )?(?:${weekday}))(?: الجاي| القادمه)?|النهارده|اليوم|بكره|بكرا|غدا?|امبارح|امس|\\d{4}-\\d{2}-\\d{2})(?=$|[^\\p{L}\\p{N}])`, 'u');

export function resolveEgyptianDate(value: string, today: string): string | undefined {
  if (/^\d/.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value ? undefined : value;
  }
  if (value.startsWith('بعد ')) return addDaysIso(today, 2);
  if (/^(بكره|بكرا|غدا?)$/.test(value)) return addDaysIso(today, 1);
  if (/^(امبارح|امس)$/.test(value)) return addDaysIso(today, -1);
  if (value === 'اليوم' || value === 'النهارده') return today;
  const name = value.replace(/^يوم /, '').split(' ')[0];
  const day = DAYS.indexOf(dayName(name));
  const currentDay = new Date(`${today}T00:00:00Z`).getUTCDay();
  const offset = (7 + day - currentDay) % 7;
  return addDaysIso(today, offset || (/ الجاي$| القادمه$/u.test(value) ? 7 : 0));
}

/** "كل خميس" is as common as "كل يوم الخميس". */
const loose = [...DAYS, ...Object.keys(WEEKDAYS), 'الحد'].map((name) => name.slice(2)).join('|');
export const RECURRENCE = new RegExp(`(?:^| )(?<recurrence>يوميا|اسبوعيا|كل (?:(?:يوم )?(?:(?:ال)?(?:${loose}))|يوم|اسبوع))(?=$|[^\\p{L}\\p{N}])`, 'u');

export function recurrenceFor(value: string): 'daily' | 'weekly' | { weekday: number } {
  if (value === 'كل يوم' || value === 'يوميا') return 'daily';
  if (value === 'كل اسبوع' || value === 'اسبوعيا') return 'weekly';
  const said = value.slice(3).replace(/^يوم /, '');
  const name = said.startsWith('ال') ? said : `ال${said}`;
  return { weekday: DAYS.indexOf(dayName(name)) };
}
