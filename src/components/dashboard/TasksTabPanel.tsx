import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { CheckSquare, Undo2 } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { refineSavedEmoji } from '../../services/gemini/eventEmoji';
import { EmptyState } from '../ui/EmptyState';
import { ListStrip } from '../tasks/ListStrip';
import { TaskCard } from '../tasks/TaskCard';
import { TaskComposer, useQuickDates, type ComposerValue } from '../tasks/TaskComposer';
import type { DashboardController } from './useDashboardController';
import { countOpenTasks, newId, sortTasks, type DayTask } from './useDayTasks';

const UNDO_MS = 4000;

export const TasksTabPanel: React.FC<{ d: DashboardController }> = ({ d }) => {
  const { activeTimeZone, todayCairoIso, tomorrowCairoIso } = d;
  const { tasks, lists, upsert, patch, remove, addList, renameList, removeList } = d.dayTasks;

  const [filter, setFilter] = useState<string>('all');
  const [undo, setUndo] = useState<DayTask | null>(null);
  const undoTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  const dates = useQuickDates(activeTimeZone, todayCairoIso);

  // A removed list can no longer be the active filter.
  const activeFilter = filter === 'all' || lists.includes(filter) ? filter : 'all';

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of tasks) if (!t.completed) c[t.listId] = (c[t.listId] ?? 0) + 1;
    return c;
  }, [tasks]);

  const visible = useMemo(
    () => sortTasks(activeFilter === 'all' ? tasks : tasks.filter((t) => t.listId === activeFilter)),
    [tasks, activeFilter]
  );

  const create = (v: ComposerValue) => {
    const id = newId();
    upsert({
      id, title: v.title, completed: false, listId: v.listId, priority: v.priority,
      scheduledDate: v.dueDate || undefined, scheduledTime: v.dueTime || undefined, dueDate: v.dueDate || undefined,
      emoji: v.emoji || undefined,
      subtasks: [], createdAt: Date.now(), updatedAtMs: Date.now(),
    });
    // Saved at once; a later Gemini answer replaces the offline guess.
    void refineSavedEmoji(v.title, v.emoji, (emoji) => patch(id, { emoji }));
  };

  const deleteWithUndo = (t: DayTask) => {
    remove(t.id);
    setUndo(t);
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
  };
  const restore = () => {
    if (!undo) return;
    upsert(undo);
    haptic('click');
    window.clearTimeout(undoTimer.current);
    setUndo(null);
  };

  return (
    <div className="space-y-2" dir="rtl">
      <ListStrip
        lists={lists}
        counts={counts}
        total={countOpenTasks(tasks)}
        active={activeFilter}
        onSelect={setFilter}
        onAdd={addList}
        onRename={renameList}
        onRemove={removeList}
      />
      <TaskComposer tz={activeTimeZone} todayIso={todayCairoIso} filter={activeFilter} lists={lists} onSubmit={create} anchors={d.taskAnchors} busy={d.taskBusy} />

      {visible.length === 0 ? (
        <EmptyState icon={CheckSquare} title="لا توجد مهام حالياً." />
      ) : (
        <div className="max-h-[55dvh] sm:max-h-[360px] space-y-1.5 overflow-y-auto overflow-x-hidden">
          {visible.map((t) => (
            <TaskCard
              key={t.id}
              task={t}
              lists={lists}
              dates={dates}
              todayIso={todayCairoIso}
              tomorrowIso={tomorrowCairoIso}
              showList={activeFilter === 'all'}
              onPatch={patch}
              onRemove={deleteWithUndo}
              anchors={d.taskAnchors}
              busy={d.taskBusy}
            />
          ))}
        </div>
      )}

      <AnimatePresence>
        {undo && (
          <m.button
            key="undo"
            type="button"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 460, damping: 36 }}
            onClick={restore}
            className="fixed bottom-[calc(11.25rem+env(safe-area-inset-bottom))] md:bottom-24 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] min-h-[44px] -translate-x-1/2 items-center gap-2 rounded-full border border-white/[0.12] bg-black px-5 text-xs font-medium text-zinc-100 shadow-[0_8px_30px_rgba(0,0,0,0.8)] cursor-pointer"
          >
            <span>تم حذف «{undo.title.slice(0, 18)}»</span>
            <span className="flex items-center gap-1 text-[var(--dr-aqua)]"><Undo2 strokeWidth={1.75} className="h-4 w-4" />تراجع</span>
          </m.button>
        )}
      </AnimatePresence>
    </div>
  );
};
