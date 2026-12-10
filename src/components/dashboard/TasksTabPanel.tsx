import React, { useEffect, useMemo, useState } from 'react';
import { CheckSquare } from 'lucide-react';
import { useMinWidth } from '../../hooks/useMinWidth';
import { haptic } from '../../services/hapticBridge';
import { refineSavedEmoji } from '../../services/gemini/eventEmoji';
import { EmptyState } from '../ui/EmptyState';
import { dayTaskToUnplacedItem, useGridDragStart } from '../timeline/GridDragBridge';
import { useQuickDates } from '../tasks/ComposerPills';
import { DAY_TASK_EDIT_EVENT, takePendingDayTaskEdit } from '../tasks/dayTaskEditBridge';
import { DayCapacityBar } from '../tasks/DayCapacityBar';
import { RolloverTriageBar } from '../tasks/RolloverTriageBar';
import { TaskCard } from '../tasks/TaskCard';
import { TaskCardEditor } from '../tasks/TaskCardEditor';
import { TaskComposer } from '../tasks/TaskComposer';
import { TaskFilterPopover } from '../tasks/TaskFilterPopover';
import { applyTaskFilters, groupUpcoming, selectLens } from '../tasks/taskLenses';
import type { TaskCardProps, TaskLens } from '../tasks/taskTypes';
import { TasksHeader } from '../tasks/TasksHeader';
import { UndoPill } from '../tasks/UndoPill';
import { UpcomingGroups } from '../tasks/UpcomingGroups';
import { useTasksView } from '../tasks/useTasksView';
import type { DashboardController } from './useDashboardController';
import { countOpenTasks, sortTasks, type DayTask } from './useDayTasks';

const EMPTY: Record<TaskLens, string> = {
  inbox: 'الوارد فاضي.', today: 'لا توجد مهام لليوم.', upcoming: 'لا توجد مهام قادمة.', all: 'لا توجد مهام حالياً.',
};

export const TasksTabPanel: React.FC<{ d: DashboardController }> = ({ d }) => {
  const { todayCairoIso: today, tomorrowCairoIso: tomorrow, taskAnchors: anchors, taskBusy: busy } = d;
  const { tasks, lists, upsert, patch, remove, addList, renameList, removeList, rolloverMode, setRolloverMode } = d.dayTasks;
  const { lens, filters, activeFilterCount, setLens, setFilters, setQuery, clearFilters } = useTasksView(lists);
  const dates = useQuickDates(d.activeTimeZone, today);
  const isDesktop = useMinWidth(1024);

  const [filterOpen, setFilterOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [undo, setUndo] = useState<DayTask | null>(null);

  // «تعديل كامل» from the grid: open that task here, whether the panel is already mounted or not.
  useEffect(() => {
    const openRequested = () => {
      const id = takePendingDayTaskEdit();
      if (!id) return;
      setOpenId(id);
      // After the inline editor's expand spring, so the whole card is what gets scrolled to.
      window.setTimeout(() => document.querySelector(`[data-task-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }), 320);
    };
    openRequested();
    window.addEventListener(DAY_TASK_EDIT_EVENT, openRequested);
    return () => window.removeEventListener(DAY_TASK_EDIT_EVENT, openRequested);
  }, []);

  // Offered only while a time grid is mounted beside the panel (desktop split view).
  const startGridDrag = useGridDragStart();
  const onStartGridDrag: TaskCardProps['onStartGridDrag'] = startGridDrag
    ? (task, e) => startGridDrag(dayTaskToUnplacedItem(task), e)
    : undefined;

  const counts = useMemo(() => {
    const open = (l: TaskLens) => countOpenTasks(selectLens(tasks, l, today));
    return { inbox: open('inbox'), today: open('today'), upcoming: open('upcoming'), all: open('all') };
  }, [tasks, today]);
  const listCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of tasks) if (!t.completed) c[t.listId] = (c[t.listId] ?? 0) + 1;
    return c;
  }, [tasks]);

  const matching = useMemo(() => sortTasks(applyTaskFilters(selectLens(tasks, lens, today), filters)), [tasks, lens, today, filters]);
  const openTask = tasks.find((t) => t.id === openId);
  // A task being edited stays on screen even after its new date or list moves it out of this view.
  const pinned = openTask && !matching.some((t) => t.id === openTask.id) ? openTask : null;
  const groups = lens === 'upcoming' ? groupUpcoming(matching, today, tomorrow) : null;

  const placedIds = new Set(d.todayPlaced.map((p) => p.dayTaskId));

  const create = (task: DayTask) => {
    upsert(task);
    // Saved at once; a later Gemini answer replaces the offline guess.
    void refineSavedEmoji(task.title, task.emoji ?? '', (emoji) => patch(task.id, { emoji }));
  };
  const deleteWithUndo = (task: DayTask) => {
    setOpenId(null);
    remove(task.id);
    setUndo(task);
  };
  const restore = () => {
    if (!undo) return;
    upsert(undo);
    haptic('click');
    setUndo(null);
  };

  const renderTask = (task: DayTask) => (
    <div key={task.id} data-task-id={task.id} className="shrink-0 scroll-my-24">
      <TaskCard
        task={task} lists={lists} dates={dates} todayIso={today} tomorrowIso={tomorrow}
        showList={filters.listId === null} onPatch={patch} onRemove={deleteWithUndo} anchors={anchors} busy={busy}
        open={!isDesktop && openId === task.id}
        onToggleOpen={(id) => setOpenId((cur) => (cur === id ? null : id))}
        onStartGridDrag={onStartGridDrag}
      />
    </div>
  );

  return (
    <div className="space-y-2 pt-2" dir="rtl">
      <div className="relative">
        <TasksHeader
          lens={lens} counts={counts} onLens={(next) => { setOpenId(null); setLens(next); }}
          query={filters.query} onQuery={setQuery}
          filterOpen={filterOpen} filterCount={activeFilterCount} onToggleFilter={() => setFilterOpen((v) => !v)}
          rolloverMode={rolloverMode} onRolloverMode={setRolloverMode}
        />
        {filterOpen && (
          <TaskFilterPopover
            filters={filters} onChange={setFilters} onClose={() => setFilterOpen(false)}
            lists={lists} counts={listCounts} total={countOpenTasks(tasks)}
            onAdd={addList} onRename={renameList} onRemove={removeList}
          />
        )}
      </div>

      {lens === 'today' && (
        <>
          <DayCapacityBar
            freeWindows={d.dayTimelineModel.freeWindows}
            placedBlocks={d.todayPlaced}
            // Everything planned for today that the grid did not place (untimed or in the tray).
            untimedTodayTasks={tasks.filter((t) => t.scheduledDate === today && !t.completed && !placedIds.has(t.id))}
            nowMin={Math.max(d.nowMinutes, d.dayTimelineModel.wakeMin)}
            wakeMin={d.dayTimelineModel.wakeMin}
            bedtimeMin={d.dayTimelineModel.bedtimeMin}
          />
          <RolloverTriageBar tasks={tasks} todayIso={today} tomorrowIso={tomorrow} onPatch={patch} />
        </>
      )}

      <TaskComposer
        todayIso={today} dates={dates} lists={lists} anchors={anchors} busy={busy} onSubmit={create}
        defaultDate={lens === 'today' ? today : lens === 'upcoming' ? tomorrow : ''}
        defaultList={filters.listId}
      />

      {matching.length === 0 && !pinned ? (
        filters.query || activeFilterCount > 0
          ? <EmptyState icon={CheckSquare} title="لا نتائج مطابقة." actionLabel="مسح التصفية" onAction={clearFilters} />
          : <EmptyState icon={CheckSquare} title={EMPTY[lens]} />
      ) : (
        <div className="flex max-h-[55dvh] flex-col gap-1.5 overflow-y-auto overflow-x-hidden has-[[data-task-editor]]:max-h-none sm:max-h-[360px] sm:has-[[data-task-editor]]:max-h-none">
          {pinned && renderTask(pinned)}
          {groups ? <UpcomingGroups groups={groups} renderTask={renderTask} /> : matching.map(renderTask)}
        </div>
      )}

      {isDesktop && openTask && (
        <TaskCardEditor
          key={openTask.id} task={openTask} lists={lists} dates={dates} todayIso={today}
          onPatch={patch} onClose={() => setOpenId(null)} anchors={anchors} busy={busy}
        />
      )}

      <UndoPill task={undo} onUndo={restore} onExpire={() => setUndo(null)} />
    </div>
  );
};
