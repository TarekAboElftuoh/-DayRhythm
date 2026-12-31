/** English wording for Today data that the engines only label in Arabic. */
const HIJRI_MONTHS = [
  'Muharram', 'Safar', 'Rabi I', 'Rabi II', 'Jumada I', 'Jumada II',
  'Rajab', 'Shaban', 'Ramadan', 'Shawwal', 'Dhu al-Qadah', 'Dhu al-Hijjah',
];

export const hijriMonthEn = (month: number): string => HIJRI_MONTHS[month - 1] ?? '';

export function hijriEn(meta: { hijriDay: number; hijriMonth: number; hijriYear: number }): string {
  const month = hijriMonthEn(meta.hijriMonth);
  if (!month || meta.hijriDay <= 0) return '';
  return `${meta.hijriDay} ${month}${meta.hijriYear > 0 ? ` ${meta.hijriYear} AH` : ''}`;
}

/** WMO weather codes, grouped as in `weatherEngine`. */
export function weatherConditionEn(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code === 1 || code === 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Light fog';
  if (code >= 51 && code <= 67) return 'Light rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorms';
  return 'Mild weather';
}

/** Weekday name of a YYYY-MM-DD key. */
export const weekdayEn = (dateKey: string, width: 'long' | 'short' = 'long'): string => {
  const date = new Date(`${dateKey}T12:00:00Z`);
  return Number.isNaN(date.getTime())
    ? dateKey
    : new Intl.DateTimeFormat('en-US', { weekday: width, timeZone: 'UTC' }).format(date);
};
