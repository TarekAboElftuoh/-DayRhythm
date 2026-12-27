import { clamp } from './constants';

export function parseTime24Minutes(hhmm: string, fallback: number): number {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  return clamp(Number(m[1]) * 60 + Number(m[2]), 0, 1439);
}
