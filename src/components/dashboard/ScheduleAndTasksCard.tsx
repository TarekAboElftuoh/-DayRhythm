import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { preloadable } from '../ui/preloadable';
import { Skeleton } from '../ui/Skeleton';
import { weekdayOfIso } from '../../engines/prayer/prayerWindows';
import { haptic } from '../../services/hapticBridge';
import { subscribeWidgetDeepLink } from '../../services/widgetDeepLinkBus';
import type { DayTask } from '../../types/rhythm/dayTask';
import { ErrorBoundary } from '../ErrorBoundary';
import { DayTaskStoreProvider } from '../tasks/DayTaskStoreContext';
import { TaskCreateHostProvider, TaskEditorHostProvider, type OpenTaskCreator } from '../tasks/TaskEditorHostContext';
import type { TaskSheetSeed } from '../tasks/taskSheetDraft';
import { UndoPill } from '../ui/UndoPill';
import { TabFadePanel } from '../ui/TabFadePanel';
import { useHeightEase } from '../ui/useHeightEase';
import { runWhenIdle, useDeferredSheet } from '../ui/useDeferredSheet';
import { useQuickDates } from '../tasks/sheet/useQuickDates';
import { GridDragBridgeProvider } from '../timeline/GridDragBridge';
import { LayoutGroup } from 'framer-motion';
import { ScheduleToolbarTarget } from './ScheduleToolbarSlot';
import { ScheduleCardHeader } from './ScheduleCardHeader';
import { ScheduleFilterBar } from './ScheduleFilterBar';
import { TodayScheduleList } from './TodayScheduleList';
import type { DashboardController } from './useDashboardController';
import type { useScheduleSplit } from './useScheduleSplit';

const loadTaskSheet = () => import('../tasks/sheet/TaskSheetModal').then((m) => ({ default: m.TaskSheetModal }));
const loadTomorrowTimeline = () => import('./TomorrowTimeline').then((m) => ({ default: m.TomorrowTimeline }));
const loadTomorrowSpecial = () => import('./TomorrowSpecialTimeline').then((m) => ({ default: m.TomorrowSpecialTimeline }));
const TaskSheetModal = lazy(loadTaskSheet);
const importTasksTabPanel = () => import('./TasksTabPanel').then((m) => ({ default: m.TasksTabPanel }));
const { Component: TasksTabPanel, preload: loadTasksTabPanel } = preloadable(importTasksTabPanel);
const { Component: TomorrowTimeline, preload: preloadTomorrow } = preloadable(loadTomorrowTimeline);
const { Component: TomorrowSpecialTimeline, preload: preloadSpecial } = preloadable(loadTomorrowSpecial);
const dayFallback = <Skeleton className="min-h-[320px]" lines={4} />;

type SheetState = { mode: 'add'; seed?: TaskSheetSeed } | { mode: 'edit'; id: string; schedule?: boolean } | null;

interface Props {
  d: DashboardController;
  /** Owned by DashboardView, which also widens the column while split. */
  split: ReturnType<typeof useScheduleSplit>;
}

export const ScheduleAndTasksCard: React.FC<Props> = ({ d, split }) => {
  const { cardSurface, scheduleCardMode, setScheduleCardMode, timelineFilter } = d;
  const { canSplit, isSplit, panel, toggleSplit, finishClose } = split;
  // Only the PC split eases. A tab change takes its new height at once: easing it left a dark gap and threw the cards below.
  const paneRef = useHeightEase<HTMLDivElement>(isSplit ? 'split' : 'single');
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [undo, setUndo] = useState<DayTask | null>(null);

  useEffect(() => runWhenIdle(() => {
    for (const load of [loadTasksTabPanel, preloadTomorrow, preloadSpecial]) void load().catch(() => undefined);
  }), []);

  useEffect(() => subscribeWidgetDeepLink((link) => {
    if (link.kind === 'add_task') { setSheet({ mode: 'add' }); return true; }
    if (link.kind === 'open_task') { setSheet({ mode: 'edit', id: link.taskId }); return true; }
    if (link.kind === 'open_schedule') { setScheduleCardMode('schedule'); return true; }
    return false;
  }), [setScheduleCardMode]);

  const editTask = sheet?.mode === 'edit' ? (d.dayTasks.tasks.find((t) => t.id === sheet.id) ?? null) : null;
  const sheetOpen = sheet !== null && (sheet.mode === 'add' || Boolean(editTask));
  const mountTaskSheet = useDeferredSheet(loadTaskSheet, sheetOpen);
  const dates = useQuickDates(d.todayCairoIso);
  const taskPrayerCtx = useMemo(
    () => ({ prayers: d.prayers, profile: d.lifeProfile, weekday: weekdayOfIso(d.todayCairoIso) }),
    [d.prayers, d.lifeProfile, d.todayCairoIso],
  );
  const openEdit = (id: string) => setSheet({ mode: 'edit', id });
  const openCreate: OpenTaskCreator = (seed) => setSheet({ mode: 'add', seed });
  const deleteWithUndo = (task: DayTask) => {
    setSheet((cur) => (cur?.mode === 'edit' && cur.id === task.id ? null : cur));
    d.dayTasks.remove(task.id);
    setUndo(task);
  };
  const restore = () => { if (!undo) return; d.dayTasks.upsert(undo); haptic('click'); setUndo(null); };

  const schedule = (
    <ScheduleToolbarTarget.Provider value={toolbar}>
      <LayoutGroup>
        <ScheduleFilterBar d={d} setTarget={setToolbar} />
      </LayoutGroup>
      <TabFadePanel activeKey={timelineFilter}>
        {timelineFilter === 'tomorrow' ? <Suspense fallback={dayFallback}><TomorrowTimeline d={d} /></Suspense>
          : timelineFilter === 'special' ? <Suspense fallback={dayFallback}><TomorrowSpecialTimeline d={d} /></Suspense>
          : <TodayScheduleList d={d} />}
      </TabFadePanel>
    </ScheduleToolbarTarget.Provider>
  );

  return (
    <ErrorBoundary sectionTitle="جدول اليوم والمهام" compact>
      <section className={`relative min-w-0 rounded-2xl border flex-1 ${cardSurface} p-3 sm:p-5 ${isSplit || scheduleCardMode === 'tasks' ? 'space-y-3' : ''}`}>
        <ScheduleCardHeader
          d={d} canSplit={canSplit} panel={panel} onToggleSplit={toggleSplit}
          onAddTask={() => setSheet({ mode: 'add' })}
        />
        <DayTaskStoreProvider store={d.dayTasks}>
          <TaskCreateHostProvider value={openCreate}>
            <TaskEditorHostProvider value={openEdit}>
              <GridDragBridgeProvider>
                <div dir={isSplit ? 'rtl' : undefined} className={isSplit ? 'flex items-start gap-4' : undefined}>
                  <div ref={paneRef} className={isSplit ? 'min-w-0 flex-1' : undefined}>
                    {isSplit ? schedule : (
                      <TabFadePanel activeKey={scheduleCardMode}>
                        {scheduleCardMode === 'schedule'
                          ? schedule
                          : <Suspense fallback={dayFallback}><TasksTabPanel d={d} onDeleteTask={deleteWithUndo} /></Suspense>}
                      </TabFadePanel>
                    )}
                  </div>
                  {isSplit && (
                    <aside
                      data-state={panel}
                      aria-label="المهام"
                      inert={panel === 'closing'}
                      onTransitionEnd={(e) => { if (e.target === e.currentTarget) finishClose(); }}
                      className="min-w-0 w-[clamp(368px,36%,472px)] shrink-0 transition-[translate,opacity] duration-[240ms] ease-out data-[state=closing]:-translate-x-6 data-[state=closing]:opacity-0 starting:-translate-x-6 starting:opacity-0 motion-reduce:duration-0"
                    >
                      <Suspense fallback={dayFallback}>
                        <TasksTabPanel d={d} onDeleteTask={deleteWithUndo} onSchedule={(id) => setSheet({ mode: 'edit', id, schedule: true })} />
                      </Suspense>
                    </aside>
                  )}
                </div>
              </GridDragBridgeProvider>
            </TaskEditorHostProvider>
          </TaskCreateHostProvider>

          {mountTaskSheet && (
            <ErrorBoundary sectionTitle="محرر المهمة" compact>
              <Suspense fallback={null}>
                <TaskSheetModal
                  isOpen={sheetOpen}
                  task={editTask}
                  focusSchedule={sheet?.mode === 'edit' && sheet.schedule}
                  seed={sheet?.mode === 'add' ? sheet.seed : undefined}
                  lists={d.dayTasks.lists}
                  dates={dates}
                  todayIso={d.todayCairoIso}
                  anchors={d.taskAnchors}
                  prayerCtx={taskPrayerCtx}
                  busy={d.taskBusy}
                  onClose={() => setSheet(null)}
                  onCreate={d.dayTasks.upsert}
                  onPatch={d.dayTasks.patch}
                  onDelete={deleteWithUndo}
                  onAddList={d.dayTasks.addList}
                />
              </Suspense>
            </ErrorBoundary>
          )}
          <UndoPill id={undo?.id ?? null} label={undo ? `حُذفت «${undo.title}»` : ''} onUndo={restore} onExpire={() => setUndo(null)} />
        </DayTaskStoreProvider>
      </section>
    </ErrorBoundary>
  );
};
