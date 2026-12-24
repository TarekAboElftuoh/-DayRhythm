import React, { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { SquareCheckBig } from 'lucide-react';
import { useAnchoredPopover } from '../ui/useAnchoredPopover';
import { EmptyState } from '../ui/EmptyState';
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
  today: 'لا توجد مهام اليوم', upcoming: 'لا توجد مهام قادمة', all: 'لا توجد مهام', done: 'لا توجد مهام منجزة',
};
const TASK_LAYOUT_TRANSITION = { layout: { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.9 } };
const TASK_EXIT = { opacity: 0, scale: 0.98, transition: { duration: 0.18 } };

interface TasksTabPanelProps {
  d: DashboardController;
  onDeleteTask?: (task: DayTask) => void;
  onSchedule?: (id: string) => void;
}

export const TasksTabPanel: React.FC<TasksTabPanelProps> = ({ d, onDeleteTask, onSchedule }) => {
  const { todayCairoIso: today, tomorrowCairoIso: tomorrow } = d;
  const { tasks, lists, patch, remove, addList, renameList, removeList, rolloverMode, setRolloverMode } = d.dayTasks;
  const { view, sort, filters, activeFilterCount, setView, setSort, setFilters, setQuery, clearFilters } = useTasksView(lists);
  const openEditor = useTaskEditorHost();
  const [filterOpen, setFilterOpen] = useState(false);
  // Anchored until the exit fade ends, so the panel never jumps while leaving.
  const [filterMounted, setFilterMounted] = useState(false);
  if (filterOpen && !filterMounted) setFilterMounted(true);
  const { anchorRef, panelRef } = useAnchoredPopover(filterMounted);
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
  const hasMatching = matching.length > 0;
  const [listPresent, setListPresent] = useState(hasMatching);
  if (hasMatching && !listPresent) setListPresent(true);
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
      className="min-w-0 shrink-0 scroll-my-4"
    >
      <TaskCard
        task={task} todayIso={today} tomorrowIso={tomorrow}
        showList={filters.listId === null} onPatch={patch} onRemove={deleteTask}
        onOpen={(id) => openEditor?.(id)}
        onSchedule={onSchedule}
        subtasksOpen={isSubtasksOpen(task)} onToggleSubtasks={toggleSubtasks}
        showDefer={view === 'today' && (!task.completed || held.has(task.id))} onStartGridDrag={onStartGridDrag}
        completionHeld={held.has(task.id)}
        onCompleted={hold} onReopened={release}
      />
    </m.div>
  );

  return (
    <div className="min-w-0 space-y-3" dir="rtl">
      <TasksHeader
        view={view} counts={counts}
        onView={(next) => { setToggledSubtasks(new Set()); setView(next); }}
        query={filters.query} onQuery={setQuery}
        filterRef={anchorRef} filterOpen={filterOpen} filterCount={activeFilterCount} onToggleFilter={() => setFilterOpen((v) => !v)}
        rolloverMode={rolloverMode} onRolloverMode={setRolloverMode}
      />
      <AnimatePresence onExitComplete={() => { if (!filterOpen) setFilterMounted(false); }}>
      {filterOpen && (
        <TaskFilterPopover
          key="task-filter"
          panelRef={panelRef} filters={filters} onChange={setFilters} sort={sort} onSort={setSort} sortDisabled={view === 'done'}
          onClose={() => setFilterOpen(false)} lists={lists} counts={listCounts} total={countOpenTasks(tasks)}
          onAdd={addList} onRename={renameList} onRemove={removeList}
        />
      )}
      </AnimatePresence>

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

      <AnimatePresence initial={false} onExitComplete={() => { if (!hasMatching) setListPresent(false); }}>
        {hasMatching && (
          <m.div
            key="task-list"
            layoutScroll={Boolean(startGridDrag)}
            className={`flex min-w-0 flex-col gap-2 ${startGridDrag ? 'max-h-[clamp(280px,52dvh,640px)] overflow-y-auto overflow-x-clip scroll-py-3' : ''}`}
          >
            {view === 'done' ? (
              <DoneTaskList tasks={matching} onReopen={(t) => patch(t.id, { completed: false })} onDelete={deleteTask} />
            ) : groups ? (
              <UpcomingGroups groups={groups} renderTask={renderTask} />
            ) : (
              <AnimatePresence initial={false} propagate>{matching.map(renderTask)}</AnimatePresence>
            )}
          </m.div>
        )}
      </AnimatePresence>
      {!listPresent && !hasMatching && (
        filters.query || activeFilterCount > 0
          ? <EmptyState icon={SquareCheckBig} title="لا نتائج مطابقة" actionLabel="مسح التصفية" onAction={clearFilters} />
          : <EmptyState icon={SquareCheckBig} title={EMPTY[view]} />
      )}
    </div>
  );
};
