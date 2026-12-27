import { getTimeZoneUtcOffsetHours } from './astronomy';

/** 12:00 on `dateIso` in `timeZone`; noon UTC is already the next day in UTC+13/+14. */
export function localNoon(dateIso: string, timeZone: string | undefined): Date {
  const utcNoon = Date.parse(`${dateIso}T12:00:00Z`);
  if (!timeZone || Number.isNaN(utcNoon)) return new Date(utcNoon);
  const at = (instant: number) => utcNoon - getTimeZoneUtcOffsetHours(timeZone, new Date(instant)) * 3_600_000;
  return new Date(at(at(utcNoon)));
}
