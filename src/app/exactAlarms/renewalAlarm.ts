import { zonedMinuteToEpochMs } from '../../engines/rhythm/zonedAlarmTime';
import type { BuildExactAlarmsInput, ExactAlarmEntry } from './types';

export const RENEWAL_ID_PREFIX = 'renewal_';
const HOUR_MS = 3_600_000;
const BEFORE_BED_MS = 1_800_000;

/** `atMs` if the user is awake then, otherwise half an hour before the latest earlier bedtime. */
function wakingTimeAtOrBefore(input: BuildExactAlarmsInput, atMs: number): number {
  const days = [
    { iso: input.todayCairoIso, plan: input.dailyRhythmPlan, timeZone: input.activeTimeZone },
    ...(input.tomorrow ? [input.tomorrow] : []),
    ...(input.laterAlarmDays ?? []),
  ];
  let earlier: number | undefined;
  for (const { iso, plan, timeZone } of days) {
    const wake = zonedMinuteToEpochMs(iso, plan.wakeMin, timeZone ?? input.activeTimeZone);
    const bed = wake + ((plan.bedtimeMin - plan.wakeMin + 1440) % 1440) * 60_000;
    if (atMs >= wake && atMs <= bed) return atMs;
    if (bed - BEFORE_BED_MS < atMs) earlier = bed - BEFORE_BED_MS;
  }
  return earlier ?? atMs;
}

/**
 * "Open the app" reminder for when the cached batch runs out: an hour before the first dose or
 * future prayer the cap dropped (moved out of sleep hours), otherwise on the last scheduled day,
 * an hour after waking.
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
  let triggerAtMs = zonedMinuteToEpochMs(lastDay.iso, lastDay.plan.wakeMin + 60, lastDay.timeZone ?? input.activeTimeZone);
  if (firstDroppedMs !== undefined && firstDroppedMs - HOUR_MS < triggerAtMs) {
    const early = wakingTimeAtOrBefore(input, firstDroppedMs - HOUR_MS);
    triggerAtMs = early > nowMs ? early : firstDroppedMs - 60_000;
  }
  if (triggerAtMs <= nowMs) return null;
  return {
    id: `${RENEWAL_ID_PREFIX}${lastDay.iso}`,
    kind: 'task',
    title: 'افتح DayRhythm لتجديد التنبيهات',
    body: 'التنبيهات المحفوظة على وشك الانتهاء، وقد تتوقف التذكيرات بعدها.',
    triggerAtMs,
    snoozeMinutes,
  };
}
