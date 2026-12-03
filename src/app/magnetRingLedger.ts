import { buildOccurrenceKey } from './alarmOccurrenceGuard';

/**
 * A magnet habit rings once a day even if its period moves afterwards. The shared key alone is not enough:
 * Android only dedupes a key for a few minutes, so we also remember the minute each alarm was set for.
 */
export const MAGNET_RING_STORAGE_KEY = 'dayrhythm_magnet_ring_v1';

/** One key per habit per day, whatever minute the magnet resolves to. */
export const magnetOccurrenceKey = (habitId: string, dateIso: string): string =>
  buildOccurrenceKey(`habit_${habitId}`, dateIso, 0);

type Ledger = { date: string; minutes: Record<string, number> };

function read(dateIso: string): Ledger {
  try {
    const parsed = JSON.parse(localStorage.getItem(MAGNET_RING_STORAGE_KEY) || 'null') as Ledger | null;
    if (parsed?.date === dateIso && parsed.minutes) return parsed;
  } catch { /* ignore */ }
  return { date: dateIso, minutes: {} };
}

/** True when an earlier alarm time for this habit already passed today and the magnet has since moved. */
export function hasMagnetRung(habitId: string, dateIso: string, startMin: number, nowMin: number): boolean {
  const set = read(dateIso).minutes[habitId];
  return set !== undefined && set !== startMin && set <= nowMin;
}

/** Call when an alarm is scheduled or fired for `startMin`. */
export function noteMagnetAlarm(habitId: string, dateIso: string, startMin: number): void {
  const ledger = read(dateIso);
  if (ledger.minutes[habitId] === startMin) return;
  ledger.minutes[habitId] = startMin;
  try { localStorage.setItem(MAGNET_RING_STORAGE_KEY, JSON.stringify(ledger)); } catch { /* ignore */ }
}
