import { NUMBER, egyptianNumber } from './numbers';

const END = '(?=$|[^\\p{L}\\p{N}])';
const PERIOD = 'صباحا|الصبح|الفجر|ص|am|مساء|بليل|بالليل|م|pm|الضهر|الظهر|العصر|المغرب|العشاء|العشا';
export const CLOCK = new RegExp(
  `(?:^| )(?:(?:الساعه|ساعه) (?<hour>${NUMBER})(?::(?<minute>\\d{2}))?(?: (?<fraction>و ?نص|و ?ربع|الا ربع))?(?: ?(?<period>${PERIOD}))?|(?<numeric>\\d{1,2}):(?<minutes>\\d{2})(?: ?(?<part>${PERIOD}))?|(?<bare>\\d{1,2}) ?(?<meridiem>${PERIOD}))${END}`, 'u',
);
const UNIT = 'ساعات|ساعه|دقيقه|دقايق|دقائق|د';
export const SPAN = `(?:(?<amount>${NUMBER}) (?<unit>${UNIT})|(?<half>نص ساعه|ربع ساعه|ساعتين|دقيقتين|ساعه|دقيقه))(?: (?<extra>و ?نص|و ?ربع))?`;
export const RELATIVE_TIME = new RegExp(`(?:^| )(?:كمان|بعد) ${SPAN}${END}`, 'u');
export const DURATION = new RegExp(`(?:^| )(?:لمده|مده|لمده قدرها) ${SPAN}${END}`, 'u');

export function spanMinutes(groups: Record<string, string>): number {
  const named = ({ 'نص ساعه': 30, 'ربع ساعه': 15, ساعتين: 120, دقيقتين: 2, ساعه: 60, دقيقه: 1 })[groups.half];
  const base = named ?? egyptianNumber(groups.amount) * (groups.unit.startsWith('ساع') ? 60 : 1);
  return base + (groups.extra ? (groups.extra.includes('نص') ? 30 : 15) : 0);
}

export function clockTime(
  groups: Record<string, string>, waking: { start: number; end: number },
): string | undefined {
  const hour = egyptianNumber(groups.hour ?? groups.numeric ?? groups.bare);
  const minute = Number(groups.minute ?? groups.minutes ?? 0);
  const period = groups.period ?? groups.part ?? groups.meridiem;
  if (hour > 23 || minute > 59 || (period && (hour < 1 || hour > 12))) return undefined;
  const fraction = groups.fraction?.includes('نص') ? 30 : groups.fraction === 'الا ربع' ? -15 : groups.fraction ? 15 : 0;
  if (fraction && minute) return undefined;
  const total = (candidate: number) => (candidate * 60 + minute + fraction + 1440) % 1440;
  let choices = [total(hour)];
  if (period) {
    // "12 at night" is midnight, "2 at night" is 02:00, and "11 at noon" is still before 12.
    const am = /^(ص|صباحا|الصبح|الفجر|am)$/.test(period)
      || (/^(بليل|بالليل)$/.test(period) && (hour === 12 || hour <= 4))
      || (/^(الضهر|الظهر)$/.test(period) && (hour === 10 || hour === 11));
    choices = [total(hour % 12 + (am ? 0 : 12))];
  } else if (hour >= 1 && hour <= 12 && groups.numeric === undefined && groups.minute === undefined) {
    choices = [total(hour % 12), total(hour % 12 + 12)].filter((m) => waking.start < waking.end
      ? m >= waking.start && m < waking.end : m >= waking.start || m < waking.end);
  }
  if (choices.length !== 1) return undefined;
  const min = choices[0];
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}
