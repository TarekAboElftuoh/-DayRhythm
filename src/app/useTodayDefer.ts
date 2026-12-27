import { useLayoutEffect, useRef } from 'react';
import { getWeekdayInTimeZone } from '../engines/prayerEngine';
import { localMoveKey } from '../engines/rhythm/localMoves';
import { setDeferredBlockStart } from './localBlockMovesStore';
import { registerTodayDefer, type TodayDeferCtx } from './todayDefer';
import type { AppBaseState } from './useAppBaseState';

type Live = Pick<TodayDeferCtx, 'liveBlocks' | 'resolvedHabits' | 'updateHabit'>;

/** Lets a snooze tap move its item on today's grid. A layout effect, so it is ready before the phone's queue is read. */
export function useTodayDefer(b: AppBaseState, live: Live): void {
  const latest = useRef({ b, live });
  latest.current = { b, live };
  useLayoutEffect(() => registerTodayDefer(() => {
    const { b: s, live: l } = latest.current;
    return {
      timeZone: s.activeTimeZone, todayIso: s.todayCairoIso, weekday: getWeekdayInTimeZone(s.activeTimeZone),
      prayers: s.prayers, plan: s.dailyRhythmPlan, profile: s.lifeProfile, sunSessions: s.sunlightSessions,
      timedTasks: s.timedDayTasks, tasks: s.dayTasks.tasks, patchTask: s.dayTasks.patch,
      getHabits: () => s.habitsRef.current,
      moveBlock: (id, dateIso, startMin) => setDeferredBlockStart(localMoveKey(dateIso, id), startMin),
      ...l,
    };
  }), []);
}
