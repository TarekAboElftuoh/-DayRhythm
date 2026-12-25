import { zonedMinuteToEpochMs } from '../../engines/rhythm/zonedAlarmTime';
import type { BuildExactAlarmsInput, ExactAlarmEntry } from './types';

export const RENEWAL_ID_PREFIX = 'renewal_';
const HOUR_MS = 3_600_000;

/**
 * "Open the app" reminder for when the cached batch runs out: an hour before the first dose or
 * future prayer the cap dropped, otherwise on the last scheduled day, an hour after waking.
 * The time never derives from `now`, so unchanged input rebuilds an identical batch.
 */
export function buildRenewalAlarm(
  input: BuildExactAlarmsInput,
  firstDroppedMs: number | undefined,
  nowMs: number,
  snoozeMinutes: number,
): ExactAlarmEntry | null {
  const lastDay = input.laterAlarmDays?.at(-1) ?? input.tomorrow;
  if (!lastDay) return null;
  let triggerAtMs = zonedMinuteToEpochMs(lastDay.iso, lastDay.plan.wakeMin + 60, input.activeTimeZone);
  if (firstDroppedMs !== undefined && firstDroppedMs - HOUR_MS < triggerAtMs) {
    triggerAtMs = firstDroppedMs - HOUR_MS > nowMs ? firstDroppedMs - HOUR_MS : firstDroppedMs - 60_000;
  }
  if (triggerAtMs <= nowMs) return null;
  return {
    id: `${RENEWAL_ID_PREFIX}${lastDay.iso}`,
    kind: 'task',
    title: 'افتح DayRhythm لتجديد التنبيهات',
    body: 'التنبيهات المحفوظة على وشك الانتهاء، وقد تتوقف تذكيرات الدواء بعدها.',
    triggerAtMs,
    snoozeMinutes,
  };
}
