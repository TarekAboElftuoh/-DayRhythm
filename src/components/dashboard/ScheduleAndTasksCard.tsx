import React, { useState } from 'react';
import { refineSavedEmoji } from '../../services/gemini/eventEmoji';
import type { DayTask } from '../../types/rhythm/dayTask';
import { ErrorBoundary } from '../ErrorBoundary';
import { AddTaskSheet } from '../tasks/AddTaskSheet';
import { useQuickDates } from '../tasks/ComposerPills';
import { DayTaskStoreProvider } from '../tasks/DayTaskStoreContext';
import { TaskEditorHostProvider } from '../tasks/TaskEditorHostContext';
import { TaskEditorOverlay } from '../tasks/TaskEditorOverlay';
import { GridDragBridgeProvider } from '../timeline/GridDragBridge';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { ScheduleCardHeader } from './ScheduleCardHeader';
import { ScheduleFilterBar } from './ScheduleFilterBar';
import { TasksTabPanel } from './TasksTabPanel';
import { TodayScheduleList } from './TodayScheduleList';
import { TomorrowSpecialTimeline } from './TomorrowSpecialTimeline';
import { TomorrowTimeline } from './TomorrowTimeline';
import type { DashboardController } from './useDashboardController';
import type { useScheduleSplit } from './useScheduleSplit';

interface Props {
  d: DashboardController;
  /** Owned by DashboardView, which also widens the column while split. */
  split: ReturnType<typeof useScheduleSplit>;
}

export const ScheduleAndTasksCard: React.FC<Props> = ({ d, split }) => {
  const { cardSurface, scheduleCardMode, timelineFilter } = d;
  const { canSplit, isSplit, panel, toggleSplit, finishClose } = split;
  const [editTaskId, setEditTaskId] = useState<string | null>(null);
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const editTask = d.dayTasks.tasks.find((t) => t.id === editTaskId);
  const dates = useQuickDates(d.activeTimeZone, d.todayCairoIso);
  const createTask = (task: DayTask) => {
    d.dayTasks.upsert(task);
    void refineSavedEmoji(task.title, task.emoji ?? '', (emoji) => d.dayTasks.patch(task.id, { emoji }));
  };
  const schedule = (
    <>
      <ScheduleFilterBar d={d} />
      {timelineFilter === 'tomorrow' ? <TomorrowTimeline d={d} />
        : timelineFilter === 'special' ? <TomorrowSpecialTimeline d={d} />
        : <TodayScheduleList d={d} />}
    </>
  );

  return (
    <MotionMaxScope>
      <ErrorBoundary sectionTitle="جدول اليوم والمهام" compact>
        <section className={`relative rounded-2xl border p-3.5 sm:p-5 flex-1 ${cardSurface}`}>
          <ScheduleCardHeader
            d={d} canSplit={canSplit} isSplit={isSplit} onToggleSplit={toggleSplit}
            onAddTask={() => setAddTaskOpen(true)}
          />
          <DayTaskStoreProvider store={d.dayTasks}>
            <TaskEditorHostProvider value={setEditTaskId}>
              <GridDragBridgeProvider>
                <div dir={isSplit ? 'rtl' : undefined} className={isSplit ? 'flex items-start gap-4' : undefined}>
                  <div className={isSplit ? 'min-w-0 flex-1' : undefined}>
                    {isSplit || scheduleCardMode === 'schedule' ? schedule : <TasksTabPanel d={d} />}
                  </div>
                  {isSplit && (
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
            </TaskEditorHostProvider>
            {editTask && (
              <TaskEditorOverlay
                key={editTask.id} task={editTask} lists={d.dayTasks.lists} dates={dates} todayIso={d.todayCairoIso}
                onPatch={d.dayTasks.patch} onClose={() => setEditTaskId(null)} onAddList={d.dayTasks.addList}
                onDelete={() => { d.dayTasks.remove(editTask.id); setEditTaskId(null); }}
                anchors={d.taskAnchors} busy={d.taskBusy}
              />
            )}
            <AddTaskSheet
              isOpen={addTaskOpen} onClose={() => setAddTaskOpen(false)}
              lists={d.dayTasks.lists} dates={dates} todayIso={d.todayCairoIso}
              anchors={d.taskAnchors} busy={d.taskBusy} onSubmit={createTask}
            />
          </DayTaskStoreProvider>
        </section>
      </ErrorBoundary>
    </MotionMaxScope>
  );
};
