import type { DailyRhythmPlan } from '../../types/dayrhythm';
import { absoluteBedtime, morningSleepStart } from '../../engines/rhythm/sleepHabitWindow';
import type { AlarmBuildCtx } from './types';

/** Minutes of a day no event, task or habit rings in: this morning's sleep and tonight's. Today and the queued tomorrow share it. */
export function sleepSilenceFor(plan: DailyRhythmPlan, sanctuaryOverrideUntilMs: number): AlarmBuildCtx['isSilencedAt'] {
  const sleepDurMin = (plan.wakeMin - plan.bedtimeMin + 1440) % 1440;
  return (minOfDay, triggerAtMs) => {
    if (sanctuaryOverrideUntilMs > triggerAtMs || sleepDurMin <= 0 || sleepDurMin >= 900) return false;
    if (plan.previousBedtimeAbsMin !== undefined) {
      return (minOfDay >= morningSleepStart(plan) && minOfDay < plan.dayStartMin) ||
        (minOfDay >= absoluteBedtime(plan) && minOfDay < 1440 + plan.wakeMin);
    }
    const m = ((minOfDay % 1440) + 1440) % 1440;
    return (m - plan.bedtimeMin + 1440) % 1440 < sleepDurMin;
  };
}
