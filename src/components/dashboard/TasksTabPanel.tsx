import React, { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { CheckSquare } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { useCompletionHold } from '../../hooks/useCompletionHold';
import { dayTaskToUnplacedItem, useGridDragStart } from '../timeline/GridDragBridge';
import { DayCapacityBar } from '../tasks/DayCapacityBar';
import { DoneTaskList } from '../tasks/DoneTaskList';
import { RolloverTriageBar } from '../tasks/RolloverTriageBar';
import { TaskCard } from '../tasks/TaskCard';
import { useTaskEditorHost } from '../tasks/TaskEditorHostContext';
import { TaskFilterPopover } from '../tasks/TaskFilterPopover';
import { applyTaskFilters, groupUpcoming } from '../tasks/taskLenses';
import type { TaskCardProps, TaskView } from '../tasks/taskTypes';
import { selectView, sortView } from '../tasks/taskViews';
import { TasksHeader } from '../tasks/TasksHeader';
import { UpcomingGroups } from '../tasks/UpcomingGroups';
import { useTasksView } from '../tasks/useTasksView';
import type { DashboardController } from './useDashboardController';
import { countOpenTasks, type DayTask } from './useDayTasks';

const EMPTY: Record<TaskView, string> = {
  today: 'لا توجد مهام لليوم.', upcoming: 'لا توجد مهام قادمة.', all: 'لا توجد مهام حالياً.', done: 'لا توجد مهام منجزة.',
};
const TASK_LAYOUT_TRANSITION = { layout: { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.9 } };
const TASK_EXIT = { opacity: 0, scale: 0.98, transition: { duration: 0.18 } };

const filterPopoverSurface = [
  '[html:not(.theme-sun)_&_[role=dialog]]:border-[var(--border-locked)] [html:not(.theme-sun)_&_[role=dialog]]:bg-black [html:not(.theme-sun)_&_[role=dialog]]:bg-none [html:not(.theme-sun)_&_[role=dialog]]:shadow-none',
  '[html.theme-sun_&_[role=dialog]]:bg-[var(--bg-surface)]',
  '[html:not(.theme-sun)_&_[role=dialog]_[role=radio]]:bg-[var(--bg-surface)]',
  '[html:not(.theme-sun)_&_[role=dialog]_[role=radio][aria-checked=true]:enabled]:border-[var(--dr-aqua)]',
  '[html:not(.theme-sun)_&_[role=dialog]_[role=radio][aria-checked=true]:enabled]:bg-[var(--dr-aqua)]/15',
].join(' ');

export const TasksTabPanel: React.FC<{ d: DashboardController; onDeleteTask?: (task: DayTask) => void }> = ({ d, onDeleteTask }) => {
  const { todayCairoIso: today, tomorrowCairoIso: tomorrow } = d;
  const { tasks, lists, patch, remove, addList, renameList, removeList, rolloverMode, setRolloverMode } = d.dayTasks;
  const { view, sort, filters, activeFilterCount, setView, setSort, setFilters, setQuery, clearFilters } = useTasksView(lists);
  const openEditor = useTaskEditorHost();
  const [filterOpen, setFilterOpen] = useState(false);
  /** Memory-only subtask expand toggles; cleared on view switch and never stored. */
  const [toggledSubtasks, setToggledSubtasks] = useState<Set<string>>(() => new Set());
  const { held, hold, release } = useCompletionHold();
  const startGridDrag = useGridDragStart();
  const onStartGridDrag: TaskCardProps['onStartGridDrag'] = startGridDrag
    ? (task, e) => startGridDrag(dayTaskToUnplacedItem(task), e)
    : undefined;

  const counts = useMemo(() => ({
    today: selectView(tasks, 'today', today).filter((t) => !t.completed).length,
    upcoming: selectView(tasks, 'upcoming', today).length,
  }), [tasks, today]);
  const listCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of tasks) if (!t.deleted && !t.completed) c[t.listId] = (c[t.listId] ?? 0) + 1;
    return c;
  }, [tasks]);

  const matching = useMemo(
    () => sortView(applyTaskFilters(selectView(tasks, view, today, undefined, held), filters), sort, view, held),
    [tasks, view, today, filters, sort, held],
  );
  const groups = view === 'upcoming' ? groupUpcoming(matching, today, tomorrow) : null;
  const placedIds = useMemo(() => new Set(d.todayPlaced.map((p) => p.dayTaskId)), [d.todayPlaced]);

  const deleteTask = onDeleteTask ?? ((task: DayTask) => remove(task.id));
  const toggleSubtasks = (id: string) => setToggledSubtasks((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const isSubtasksOpen = (task: DayTask) =>
    task.subtasks.length > 0 && (view === 'today' ? !toggledSubtasks.has(task.id) : toggledSubtasks.has(task.id));

  const renderTask = (task: DayTask) => (
    <m.div
      key={task.id}
      layout="position"
      transition={TASK_LAYOUT_TRANSITION}
      exit={TASK_EXIT}
      data-task-id={task.id}
      className="shrink-0 scroll-my-24"
    >
      <TaskCard
        task={task} todayIso={today} tomorrowIso={tomorrow}
        showList={filters.listId === null} onPatch={patch} onRemove={deleteTask}
        onOpen={(id) => openEditor?.(id)}
        subtasksOpen={isSubtasksOpen(task)} onToggleSubtasks={toggleSubtasks}
        showDefer={view === 'today' && !task.completed} onStartGridDrag={onStartGridDrag}
        onCompleted={hold} onReopened={release}
      />
    </m.div>
  );

  return (
    <div className="space-y-3 [html:not(.theme-sun)_&_.glass-card]:bg-black [html:not(.theme-sun)_&_.glass-card]:bg-none [html:not(.theme-sun)_&_.glass-card]:shadow-none" dir="rtl">
      <div className={`relative ${filterPopoverSurface}`}>
        <TasksHeader
          view={view} counts={counts}
          onView={(next) => { setToggledSubtasks(new Set()); setView(next); }}
          query={filters.query} onQuery={setQuery}
          filterOpen={filterOpen} filterCount={activeFilterCount} onToggleFilter={() => setFilterOpen((v) => !v)}
          rolloverMode={rolloverMode} onRolloverMode={setRolloverMode}
        />
        {filterOpen && (
          <TaskFilterPopover
            filters={filters} onChange={setFilters} sort={sort} onSort={setSort} sortDisabled={view === 'done'}
            onClose={() => setFilterOpen(false)} lists={lists} counts={listCounts} total={countOpenTasks(tasks)}
            onAdd={addList} onRename={renameList} onRemove={removeList}
          />
        )}
      </div>

      {view === 'today' && (
        <>
          <DayCapacityBar
            freeWindows={d.dayTimelineModel.freeWindows} placedBlocks={d.todayPlaced}
            untimedTodayTasks={tasks.filter((t) => t.scheduledDate === today && !t.completed && !placedIds.has(t.id))}
            nowMin={Math.max(d.nowMinutes, d.dayTimelineModel.wakeMin)}
            wakeMin={d.dayTimelineModel.wakeMin} bedtimeMin={d.dayTimelineModel.bedtimeMin}
          />
          <RolloverTriageBar tasks={tasks} todayIso={today} tomorrowIso={tomorrow} onPatch={patch} />
        </>
      )}

      {matching.length === 0 ? (
        filters.query || activeFilterCount > 0
          ? (
            <div className="flex flex-col items-center pb-4">
              <EmptyState icon={CheckSquare} title="لا نتائج مطابقة." />
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-muted)] cursor-pointer transition-colors hover:text-[var(--text-primary)]"
              >
                مسح التصفية
              </button>
            </div>
          )
          : <EmptyState icon={CheckSquare} title={EMPTY[view]} />
      ) : (
        <MotionMaxScope>
          <m.div layoutScroll className="flex max-h-[55dvh] flex-col gap-1.5 overflow-y-auto overflow-x-hidden sm:max-h-[360px]">
            {view === 'done' ? (
              <DoneTaskList tasks={matching} onReopen={(t) => patch(t.id, { completed: false })} onDelete={deleteTask} />
            ) : groups ? (
              <UpcomingGroups groups={groups} renderTask={renderTask} />
            ) : (
              <AnimatePresence initial={false}>{matching.map(renderTask)}</AnimatePresence>
            )}
          </m.div>
        </MotionMaxScope>
      )}
    </div>
  );
};
