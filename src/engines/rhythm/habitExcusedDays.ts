import type { LifeProfile, TravelState } from '../../types/dayrhythm';
import type { DynamicHabit } from '../../types/rhythm/habits';
import type { SpecialFastDecisions } from '../../utils/specialFastDecisions';
import { getDateIsoInTimeZone } from '../prayerEngine';
import { weekdayOfIso } from '../prayer/prayerWindows';
import { filterTravelPausedHabits } from '../schedule/travelPause';
import { habitAgeMs } from './habitAge';
import { isFastingDay } from './seasonalSleep';

export interface HabitExcuseEnv {
  timeZone: string;
  profile: Pick<LifeProfile, 'fastingDays'>;
  travelState?: TravelState;
  specialFastDecisions?: SpecialFastDecisions;
}

/** Past days that never asked for this habit: before it existed, its skipped fasts, a trip that paused it. */
export function habitExcusedOn(habit: DynamicHabit, env: HabitExcuseEnv | null): (iso: string) => boolean {
  if (!env) return () => false;
  const born = habitAgeMs(habit);
  const bornIso = born ? getDateIsoInTimeZone(env.timeZone, new Date(born)) : '';
  const skipsFasts = Boolean(habit.skipOnFasting || habit.suhoorPolicy === 'skip-fasting');
  return (iso) =>
    iso < bornIso ||
    filterTravelPausedHabits([habit], env.travelState, iso).length === 0 ||
    (skipsFasts && isFastingDay({
      weekday: weekdayOfIso(iso) ?? 0, fastingDays: env.profile.fastingDays, dateIso: iso, timeZone: env.timeZone,
      fastingOverride: env.specialFastDecisions?.[iso] ?? 'auto',
    }));
}
