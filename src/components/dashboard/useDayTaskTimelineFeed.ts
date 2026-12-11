import { useMemo } from 'react';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import type { DayTask, TaskRolloverMode } from '../../types/rhythm/dayTask';
import {
  buildLockedIntervalsAndBlocks,
  gridTasks,
  ringableDayTasks,
  selectTimedDayTasksOn,
  selectUntimedDayTasksOn,
} from '../../engines/lifeRhythmEngine';
import { weekdayOfIso } from '../../engines/prayer/prayerWindows';

export interface DayTaskTimelineFeedInput {
  allDayTasks: DayTask[];
  rolloverMode: TaskRolloverMode;
  todayCairoIso: string;
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  lifeProfile: LifeProfile;
}

/**
 * Splits DayTasks into unfiltered selectors (for alarms/upcoming/readDay) and grid-visible feeds
 * (excluding `'hidden'` tasks). `ringable` always uses unfiltered `timed`.
 */
export function useDayTaskTimelineFeed({
  allDayTasks,
  rolloverMode,
  todayCairoIso,
  prayers,
  dailyRhythmPlan,
  lifeProfile,
}: DayTaskTimelineFeedInput) {
  const timed = useMemo(
    () => selectTimedDayTasksOn(allDayTasks, todayCairoIso, rolloverMode),
    [allDayTasks, todayCairoIso, rolloverMode],
  );
  const untimed = useMemo(
    () => selectUntimedDayTasksOn(allDayTasks, todayCairoIso, rolloverMode),
    [allDayTasks, todayCairoIso, rolloverMode],
  );
  const gridTimed = useMemo(() => gridTasks(timed), [timed]);
  const gridUntimed = useMemo(() => gridTasks(untimed), [untimed]);
  const collisionIntervals = useMemo(
    () => buildLockedIntervalsAndBlocks(prayers, dailyRhythmPlan, lifeProfile, weekdayOfIso(todayCairoIso)).collisionIntervals,
    [prayers, dailyRhythmPlan, lifeProfile, todayCairoIso],
  );
  // Same anchor source as الجدول: prayers + sleep only (advisory whisper in the task time scrub).
  const taskAnchors = useMemo(
    () => collisionIntervals.filter((i) => i.kind === 'prayer' || i.kind === 'sleep'),
    [collisionIntervals],
  );
  // القادم skips tasks blocked by any prayer, sleep, Suhoor or nap window: those sit in the tray.
  const ringable = useMemo(() => ringableDayTasks(timed, collisionIntervals), [timed, collisionIntervals]);

  return { timed, untimed, gridTimed, gridUntimed, collisionIntervals, taskAnchors, ringable };
}
