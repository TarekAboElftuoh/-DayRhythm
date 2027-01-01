/** UTC offsets of IANA zones and event ranges written with them. */
import { DEFAULT_TZ } from './defaultTimeZone';
import { getDateIsoInTimeZone } from './formatting';

/** Building a formatter costs far more than using it, and one day's plan asks for dozens of offsets. */
const offsetFormats = new Map<string, Intl.DateTimeFormat>();
const offsetFormatFor = (timeZone: string): Intl.DateTimeFormat => {
  let format = offsetFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' });
    offsetFormats.set(timeZone, format);
  }
  return format;
};

export function getTimeZoneUtcOffsetHours(
  timeZone: string = DEFAULT_TZ,
  date: Date = new Date()
): number {
  try {
    const parts = offsetFormatFor(timeZone).formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+2';
    if (tzPart === 'GMT' || tzPart === 'UTC') return 0;
    const match = tzPart.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (match) {
      const sign = match[1] === '-' ? -1 : 1;
      const hrs = Number(match[2]);
      const mins = Number(match[3] ?? '0');
      return sign * (hrs + mins / 60);
    }
  } catch {
    // fallback below
  }
  return 2;
}

export function getTimeZoneOffsetString(
  timeZone: string = DEFAULT_TZ,
  date: Date = new Date()
): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+2';
    if (tzPart === 'GMT' || tzPart === 'UTC') return '+00:00';
    const match = tzPart.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (match) {
      const sign = match[1];
      const hrs = match[2].padStart(2, '0');
      const mins = (match[3] ?? '00').padStart(2, '0');
      return `${sign}${hrs}:${mins}`;
    }
  } catch {
    // fallback below
  }
  const offsetHours = getTimeZoneUtcOffsetHours(timeZone, date);
  const sign = offsetHours >= 0 ? '+' : '-';
  const absTotalMin = Math.round(Math.abs(offsetHours) * 60);
  const hh = String(Math.floor(absTotalMin / 60)).padStart(2, '0');
  const mm = String(absTotalMin % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

export function computeEventRangeInTimeZone(
  dateIso?: string,
  startTime24?: string,
  durationMinutes?: number,
  timeZone: string = DEFAULT_TZ
): { startDateTime: string; endDateTime: string } {
  const safeTz = timeZone || DEFAULT_TZ;
  const baseDate = dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : getDateIsoInTimeZone(safeTz);
  const timeMatch = startTime24?.match(/^(\d{1,2}):(\d{2})$/);
  const hh = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 9;
  const mm = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
  // Google Calendar API requires end > start: 0-min events are stored with 1 min window (durationMin = 0 on read)
  const duration =
    durationMinutes === 0
      ? 1
      : typeof durationMinutes === 'number' && durationMinutes > 0
        ? Math.round(durationMinutes)
        : 30;

  const hhStr = String(hh).padStart(2, '0');
  const mmStr = String(mm).padStart(2, '0');
  const approxStart = new Date(`${baseDate}T${hhStr}:${mmStr}:00Z`);
  const pass1Offset = getTimeZoneOffsetString(safeTz, approxStart);
  const pass1Ms = new Date(`${baseDate}T${hhStr}:${mmStr}:00${pass1Offset}`).getTime();
  const startOffset = getTimeZoneOffsetString(safeTz, new Date(pass1Ms));
  const startStr = `${baseDate}T${hhStr}:${mmStr}:00${startOffset}`;
  const startMs = new Date(startStr).getTime();
  const endMs = startMs + duration * 60_000;

  // Format end in safeTz local wall-clock with its offset
  const endParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(endMs));

  const ey = endParts.find((p) => p.type === 'year')?.value ?? baseDate.slice(0, 4);
  const em = endParts.find((p) => p.type === 'month')?.value ?? baseDate.slice(5, 7);
  const ed = endParts.find((p) => p.type === 'day')?.value ?? baseDate.slice(8, 10);
  const ehhRaw = endParts.find((p) => p.type === 'hour')?.value ?? '10';
  const ehh = ehhRaw === '24' ? '00' : ehhRaw;
  const emm = endParts.find((p) => p.type === 'minute')?.value ?? '00';
  const endDateIso = `${ey}-${em}-${ed}`;
  const endOffset = getTimeZoneOffsetString(safeTz, new Date(endMs));
  const endStr = `${endDateIso}T${ehh}:${emm}:00${endOffset}`;

  return { startDateTime: startStr, endDateTime: endStr };
}
