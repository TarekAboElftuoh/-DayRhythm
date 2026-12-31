import React, { useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { SquareCheckBig } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { DoneTaskList } from '../tasks/DoneTaskList';
import { groupUpcoming } from '../tasks/taskLenses';
import type { TaskView } from '../tasks/taskTypes';
import { UpcomingGroups } from '../tasks/UpcomingGroups';
import type { DayTask } from './useDayTasks';

const EMPTY: Record<TaskView, string> = {
  today: 'لا توجد مهام اليوم', upcoming: 'لا توجد مهام قادمة', all: 'لا توجد مهام', done: 'لا توجد مهام منجزة',
};

/** One task view. Mounted per view, so "the last row finished leaving" never carries over to the next tab. */
export const TaskViewList: React.FC<{
  view: TaskView;
  tasks: DayTask[];
  today: string;
  tomorrow: string;
  scrolls: boolean;
  filtered: boolean;
  onClearFilters: () => void;
  onReopen: (task: DayTask) => void;
  onDelete: (task: DayTask) => void;
  renderTask: (task: DayTask) => React.ReactElement;
}> = ({ view, tasks, today, tomorrow, scrolls, filtered, onClearFilters, onReopen, onDelete, renderTask }) => {
  const hasTasks = tasks.length > 0;
  const [listPresent, setListPresent] = useState(hasTasks);
  if (hasTasks && !listPresent) setListPresent(true);

  return (
    <>
      <AnimatePresence initial={false} onExitComplete={() => { if (!hasTasks) setListPresent(false); }}>
        {hasTasks && (
          <m.div
            key="task-list"
            layoutScroll={scrolls}
            className={`flex min-w-0 flex-col gap-2 ${scrolls ? 'max-h-[clamp(280px,52dvh,640px)] overflow-y-auto overflow-x-clip scroll-py-3' : ''}`}
          >
            {view === 'done' ? (
              <DoneTaskList tasks={tasks} onReopen={onReopen} onDelete={onDelete} />
            ) : view === 'upcoming' ? (
              <UpcomingGroups groups={groupUpcoming(tasks, today, tomorrow)} renderTask={renderTask} />
            ) : (
              <AnimatePresence initial={false} propagate>{tasks.map(renderTask)}</AnimatePresence>
            )}
          </m.div>
        )}
      </AnimatePresence>
      {!listPresent && !hasTasks && (filtered
        ? <EmptyState icon={SquareCheckBig} title="لا نتائج مطابقة" actionLabel="مسح التصفية" onAction={onClearFilters} />
        : <EmptyState icon={SquareCheckBig} title={EMPTY[view]} />)}
    </>
  );
};
