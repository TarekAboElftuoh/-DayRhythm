import React from 'react';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { ErrorBoundary } from '../ErrorBoundary';
import { GridDragBridgeProvider } from '../timeline/GridDragBridge';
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
  const { canSplit, isSplit, toggleSplit } = split;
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
          <GridDragBridgeProvider>
            {isSplit ? (
              <div dir="rtl" className="grid lg:grid-cols-[minmax(340px,400px)_1fr] gap-4 items-start">
                <div className="min-w-0 pt-2.5"><TasksTabPanel d={d} /></div>
                <div className="min-w-0">{schedule}</div>
              </div>
            ) : scheduleCardMode === 'schedule' ? (
              schedule
            ) : (
              <TasksTabPanel d={d} />
            )}
          </GridDragBridgeProvider>
        </section>
      </ErrorBoundary>
    </MotionMaxScope>
  );
};
