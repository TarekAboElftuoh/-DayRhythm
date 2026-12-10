import React from 'react';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { ErrorBoundary } from '../ErrorBoundary';
import { GridDragBridgeProvider } from '../timeline/GridDragBridge';
import { DayTaskStoreProvider } from '../tasks/DayTaskStoreContext';
import { ScheduleCardHeader } from './ScheduleCardHeader';
import { ScheduleFilterBar } from './ScheduleFilterBar';
import { TomorrowSpecialTimeline } from './TomorrowSpecialTimeline';
import { TodayScheduleList } from './TodayScheduleList';
import { TomorrowTimeline } from './TomorrowTimeline';
import { TasksTabPanel } from './TasksTabPanel';
import type { useScheduleSplit } from './useScheduleSplit';
import type { DashboardController } from './useDashboardController';

interface Props {
  d: DashboardController;
  /** Owned by DashboardView, which also widens the column while split. */
  split: ReturnType<typeof useScheduleSplit>;
}

export const ScheduleAndTasksCard: React.FC<Props> = ({ d, split }) => {
  const { cardSurface, scheduleCardMode, timelineFilter } = d;
  const { canSplit, isSplit, panel, toggleSplit, finishClose } = split;
  const schedule = (
    <>
      <ScheduleFilterBar d={d} />
      {timelineFilter === 'tomorrow' ? (
        <TomorrowTimeline d={d} />
      ) : timelineFilter === 'special' ? (
        <TomorrowSpecialTimeline d={d} />
      ) : (
        <TodayScheduleList d={d} />
      )}
    </>
  );
  return (
    <MotionMaxScope>
      {/* Today's schedule + المهام: one pane with a switch, or both side by side on desktop. */}
      <ErrorBoundary sectionTitle="جدول اليوم والمهام" compact>
        <section className={`relative rounded-2xl border p-3.5 sm:p-5 flex-1 ${cardSurface}`}>
          <ScheduleCardHeader d={d} canSplit={canSplit} isSplit={isSplit} onToggleSplit={toggleSplit} />
          <DayTaskStoreProvider store={d.dayTasks}>
            <GridDragBridgeProvider>
              {/* The schedule keeps this one slot in both modes, so toggling never remounts the grid. */}
              <div dir={isSplit ? 'rtl' : undefined} className={isSplit ? 'flex items-start gap-4' : undefined}>
                <div className={isSplit ? 'min-w-0 flex-1' : undefined}>
                  {isSplit || scheduleCardMode === 'schedule' ? schedule : <TasksTabPanel d={d} />}
                </div>
                {isSplit && (
                  // `translate` (not `transform`) is what Tailwind v4's translate utilities set.
                  <aside
                    data-state={panel}
                    onTransitionEnd={(e) => { if (e.target === e.currentTarget) finishClose(); }}
                    className="w-[380px] shrink-0 pt-2.5 transition-[translate,opacity] duration-[240ms] ease-out data-[state=closing]:-translate-x-6 data-[state=closing]:opacity-0 starting:-translate-x-6 starting:opacity-0 motion-reduce:duration-0"
                  >
                    <TasksTabPanel d={d} />
                  </aside>
                )}
              </div>
            </GridDragBridgeProvider>
          </DayTaskStoreProvider>
        </section>
      </ErrorBoundary>
    </MotionMaxScope>
  );
};
