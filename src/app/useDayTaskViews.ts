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
  const timedDayTasks = useMemo(() => selectTimedDayTasksOn(tasks, todayIso, rolloverMode), [tasks, todayIso, rolloverMode]);
  const untimedDayTasksToday = useMemo(() => selectUntimedDayTasksOn(tasks, todayIso, rolloverMode), [tasks, todayIso, rolloverMode]);
  const ringable = useMemo(
    () => ringableDayTasks(
      timedDayTasks,
      buildLockedIntervalsAndBlocks(prayers, plan, profile, weekdayOfIso(todayIso) ?? undefined).collisionIntervals
    ),
    [timedDayTasks, prayers, plan, profile, todayIso]
  );
  return { timedDayTasks, ringableDayTasks: ringable, untimedDayTasksToday };
}
