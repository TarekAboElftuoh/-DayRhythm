import { useMemo } from 'react';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../types/dayrhythm';
import type { DayTask, TaskRolloverMode } from '../types/rhythm/dayTask';
import { weekdayOfIso } from '../engines/prayer/prayerWindows';
import { ringableDayTasks, selectTimedDayTasksOn, selectUntimedDayTasksOn } from '../engines/rhythm/dayTaskTimeline';
import { buildLockedIntervalsAndBlocks } from '../engines/rhythm/timelineIntervals';

/**
 * Today's DayTask projections. `timedDayTasks` is unfiltered (timeline occupancy);
 * `ringableDayTasks` is what reminders, exact alarms and the capsule get.
 */
export function useDayTaskViews(p: {
  tasks: DayTask[];
  rolloverMode: TaskRolloverMode;
  todayIso: string;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
}) {
  const { tasks, rolloverMode, todayIso, prayers, plan, profile } = p;
  const weekday = weekdayOfIso(todayIso);
  const prayerCtx = useMemo(() => ({ prayers, profile, weekday }), [prayers, profile, weekday]);
  const timedDayTasks = useMemo(() => selectTimedDayTasksOn(tasks, todayIso, rolloverMode, prayerCtx), [tasks, todayIso, rolloverMode, prayerCtx]);
  const untimedDayTasksToday = useMemo(() => selectUntimedDayTasksOn(tasks, todayIso, rolloverMode, prayerCtx), [tasks, todayIso, rolloverMode, prayerCtx]);
  const ringable = useMemo(
    () => ringableDayTasks(
      timedDayTasks,
      buildLockedIntervalsAndBlocks(prayers, plan, profile, weekday).collisionIntervals
    ),
    [timedDayTasks, prayers, plan, profile, weekday]
  );
  return { timedDayTasks, ringableDayTasks: ringable, untimedDayTasksToday };
}
