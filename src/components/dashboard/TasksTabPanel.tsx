import React, { useMemo, useState } from 'react';
import { CheckSquare } from 'lucide-react';
import { useMinWidth } from '../../hooks/useMinWidth';
import { haptic } from '../../services/hapticBridge';
import { EmptyState } from '../ui/EmptyState';
import { dayTaskToUnplacedItem, useGridDragStart } from '../timeline/GridDragBridge';
import { useQuickDates } from '../tasks/ComposerPills';
import { DayCapacityBar } from '../tasks/DayCapacityBar';
import { DoneTaskList } from '../tasks/DoneTaskList';
import { RolloverTriageBar } from '../tasks/RolloverTriageBar';
import { TaskCard } from '../tasks/TaskCard';
import { TaskEditorOverlay } from '../tasks/TaskEditorOverlay';
import { TaskFilterPopover } from '../tasks/TaskFilterPopover';
import { applyTaskFilters, groupUpcoming } from '../tasks/taskLenses';
import type { TaskCardProps, TaskView } from '../tasks/taskTypes';
import { selectView, sortView } from '../tasks/taskViews';
import { TasksHeader } from '../tasks/TasksHeader';
import { UndoPill } from '../tasks/UndoPill';
import { UpcomingGroups } from '../tasks/UpcomingGroups';
import { useTasksView } from '../tasks/useTasksView';
import type { DashboardController } from './useDashboardController';
import { countOpenTasks, type DayTask } from './useDayTasks';

const EMPTY: Record<TaskView, string> = {
  today: 'لا توجد مهام لليوم.', upcoming: 'لا توجد مهام قادمة.', all: 'لا توجد مهام حالياً.', done: 'لا توجد مهام منجزة.',
};

export const TasksTabPanel: React.FC<{ d: DashboardController }> = ({ d }) => {
  const { todayCairoIso: today, tomorrowCairoIso: tomorrow, taskAnchors: anchors, taskBusy: busy } = d;
  const { tasks, lists, upsert, patch, remove, addList, renameList, removeList, rolloverMode, setRolloverMode } = d.dayTasks;
  const { view, sort, filters, activeFilterCount, setView, setSort, setFilters, setQuery, clearFilters } = useTasksView(lists);
  const dates = useQuickDates(d.activeTimeZone, today);
  const isDesktop = useMinWidth(1024);

  const [filterOpen, setFilterOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [undo, setUndo] = useState<DayTask | null>(null);
  /** Memory-only subtask expand toggles; cleared on view switch and never stored. */
  const [toggledSubtasks, setToggledSubtasks] = useState<Set<string>>(() => new Set());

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
    () => sortView(applyTaskFilters(selectView(tasks, view, today), filters), sort, view),
    [tasks, view, today, filters, sort],
  );
  const openTask = view === 'done' ? undefined : tasks.find((t) => t.id === openId);
  const pinned = openTask && !matching.some((t) => t.id === openTask.id) ? openTask : null;
  const groups = view === 'upcoming' ? groupUpcoming(matching, today, tomorrow) : null;
  const placedIds = useMemo(() => new Set(d.todayPlaced.map((p) => p.dayTaskId)), [d.todayPlaced]);

  const deleteWithUndo = (task: DayTask) => { setOpenId(null); remove(task.id); setUndo(task); };
  const restore = () => { if (!undo) return; upsert(undo); haptic('click'); setUndo(null); };
  const toggleSubtasks = (id: string) => setToggledSubtasks((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const isSubtasksOpen = (task: DayTask) =>
    task.subtasks.length > 0 && (view === 'today' ? !toggledSubtasks.has(task.id) : toggledSubtasks.has(task.id));

  const renderTask = (task: DayTask) => (
    <div key={task.id} data-task-id={task.id} className="shrink-0 scroll-my-24">
      <TaskCard
        task={task} lists={lists} dates={dates} todayIso={today} tomorrowIso={tomorrow}
        showList={filters.listId === null} onPatch={patch} onRemove={deleteWithUndo} onAddList={addList}
        anchors={anchors} busy={busy} open={!isDesktop && openId === task.id}
        onToggleOpen={(id) => setOpenId((cur) => (cur === id ? null : id))}
        subtasksOpen={isSubtasksOpen(task)} onToggleSubtasks={toggleSubtasks}
        showDefer={view === 'today' && !task.completed} onStartGridDrag={onStartGridDrag}
      />
    </div>
  );

  return (
    <div className="space-y-2 pt-2" dir="rtl">
      <div className="relative">
        <TasksHeader
          view={view} counts={counts}
          onView={(next) => { setOpenId(null); setToggledSubtasks(new Set()); setView(next); }}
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

      {matching.length === 0 && !pinned ? (
        filters.query || activeFilterCount > 0
          ? <EmptyState icon={CheckSquare} title="لا نتائج مطابقة." actionLabel="مسح التصفية" onAction={clearFilters} />
          : <EmptyState icon={CheckSquare} title={EMPTY[view]} />
      ) : (
        <div className="flex max-h-[55dvh] flex-col gap-1.5 overflow-y-auto overflow-x-hidden has-[[data-task-editor]]:max-h-none sm:max-h-[360px] sm:has-[[data-task-editor]]:max-h-none">
          {view === 'done' ? (
            <DoneTaskList tasks={matching} onReopen={(t) => patch(t.id, { completed: false })} onDelete={deleteWithUndo} />
          ) : (
            <>
              {pinned && renderTask(pinned)}
              {groups ? <UpcomingGroups groups={groups} renderTask={renderTask} /> : matching.map(renderTask)}
            </>
          )}
        </div>
      )}

      {isDesktop && openTask && (
        <TaskEditorOverlay
          key={openTask.id} task={openTask} lists={lists} dates={dates} todayIso={today}
          onPatch={patch} onClose={() => setOpenId(null)} onAddList={addList}
          onDelete={() => deleteWithUndo(openTask)} anchors={anchors} busy={busy}
        />
      )}

      <UndoPill task={undo} onUndo={restore} onExpire={() => setUndo(null)} />
    </div>
  );
};
