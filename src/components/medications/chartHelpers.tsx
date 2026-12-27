import { MedicationItem } from '../../types/dayrhythm';
import { countDosesTakenOnDate } from '../../engines/rhythm/medicationSafety';

const AR_SHORT_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export function parseIsoUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
}

export function addDaysUtc(baseDate: Date, offsetDays: number): Date {
  const dt = new Date(baseDate.getTime());
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  return dt;
}

export function toIsoDateUtc(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatArabicShortDate(dt: Date): string {
  return `${dt.getUTCDate()} ${AR_SHORT_MONTHS[dt.getUTCMonth()] ?? ''}`;
}

export function getDoseTimes(med: MedicationItem): string[] {
  if (med.times24 && med.times24.length > 0) return med.times24;
  if (med.time24) return [med.time24];
  return [];
}

export function isMedScheduledOnWeekday(med: MedicationItem, weekdayNum: number): boolean {
  if (!med.daysOfWeek || med.daysOfWeek.length === 0) return true;
  return med.daysOfWeek.includes(weekdayNum);
}

export function getDosesTakenOnDate(med: MedicationItem, dateIso: string, _todayCairoIso: string): number {
  return countDosesTakenOnDate(med, dateIso);
}
