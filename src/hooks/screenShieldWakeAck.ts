import { DISMISSED_KEYS_STORAGE_KEY, FIRED_KEYS_STORAGE_KEY } from '../app/alarmOccurrenceGuard';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';

/** Night wake-ups only: `wake_core_` (daytime sleep) does not match. */
const WAKE_KEY = /^(?:wake|suhoor)_(\d{4}-\d{2}-\d{2})_(\d+)$/;

function keys(area: 'localStorage' | 'sessionStorage', name: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(window[area].getItem(name) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** The latest wake or Suhoor alarm that already rang or was answered here, on this or another device. */
export function latestWakeAckMs(timeZone: string, nowMs: number): number | undefined {
  if (typeof window === 'undefined') return undefined;
  let latest: number | undefined;
  for (const key of [...keys('localStorage', DISMISSED_KEYS_STORAGE_KEY), ...keys('sessionStorage', FIRED_KEYS_STORAGE_KEY)]) {
    const match = typeof key === 'string' ? WAKE_KEY.exec(key) : null;
    if (!match) continue;
    const at = zonedMinuteToEpochMs(match[1], Number(match[2]), timeZone);
    if (at <= nowMs && (latest === undefined || at > latest)) latest = at;
  }
  return latest;
}
