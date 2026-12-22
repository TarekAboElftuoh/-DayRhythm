import { addDaysIso } from '../../engines/hydration/hydrationDays';

const DAYS = ['الاحد', 'الاتنين', 'التلات', 'الاربع', 'الخميس', 'الجمعه', 'السبت'];
const WEEKDAYS: Record<string, string> = {
  الاثنين: 'الاتنين', الثلاثاء: 'التلات', الاربعاء: 'الاربع', الاربعا: 'الاربع', التلاتاء: 'التلات',
};
const weekday = [...DAYS, ...Object.keys(WEEKDAYS)].join('|');
export const DATE = new RegExp(`(?:^| )(?<date>بعد (?:بكره|بكرا|غد)|(?:يوم )?(?:${weekday})(?: الجاي| القادمه)?|النهارده|اليوم|بكره|بكرا|غدا?|امبارح|امس|\\d{4}-\\d{2}-\\d{2})(?=$|[^\\p{L}\\p{N}])`, 'u');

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
  const day = DAYS.indexOf(WEEKDAYS[name] ?? name);
  const currentDay = new Date(`${today}T00:00:00Z`).getUTCDay();
  const offset = (7 + day - currentDay) % 7;
  return addDaysIso(today, offset || (/ الجاي$| القادمه$/u.test(value) ? 7 : 0));
}

export const RECURRENCE = new RegExp(`(?:^| )(?<recurrence>يوميا|اسبوعيا|كل (?:(?:يوم )?(?:${weekday})|يوم|اسبوع))(?=$|[^\\p{L}\\p{N}])`, 'u');

export function recurrenceFor(value: string): 'daily' | 'weekly' | { weekday: number } {
  if (value === 'كل يوم' || value === 'يوميا') return 'daily';
  if (value === 'كل اسبوع' || value === 'اسبوعيا') return 'weekly';
  const name = value.slice(3).replace(/^يوم /, '');
  return { weekday: DAYS.indexOf(WEEKDAYS[name] ?? name) };
}
