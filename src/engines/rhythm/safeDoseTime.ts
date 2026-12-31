import { addDaysIso } from '../schedule/travelPause';
import { formatMinutes12h, getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../prayerEngine';

/** Day word before a safe time that is not today: a bare "09:00 ص" reads as already past. '' for today. */
export function safeDoseDayAr(safeAtMs: number, timeZone: string, nowMs = Date.now()): string {
  const day = getDateIsoInTimeZone(timeZone, new Date(safeAtMs));
  const today = getDateIsoInTimeZone(timeZone, new Date(nowMs));
  if (day === today) return '';
  return day === addDaysIso(today, 1) ? 'غداً' : `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;
}

export function safeDoseTimeAr(safeAtMs: number, timeZone: string, nowMs = Date.now()): string {
  const clock = formatMinutes12h(getNowMinutesInTimeZone(timeZone, new Date(safeAtMs)), 'ar');
  return [safeDoseDayAr(safeAtMs, timeZone, nowMs), clock].filter(Boolean).join(' ');
}
