import React, { useMemo } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { Calendar, CheckSquare, Columns2, Plus } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { SCRUB_SPRING } from '../ui/scrub/tokens';
import { taskTabCue } from '../tasks/taskViews';
import { TasksTabCue } from './TasksTabCue';
import type { DashboardController } from './useDashboardController';

interface Props {
  d: DashboardController;
  canSplit: boolean;
  isSplit: boolean;
  onToggleSplit: () => void;
  onAddTask: () => void;
}

export const ScheduleCardHeader: React.FC<Props> = ({ d, canSplit, isSplit, onToggleSplit, onAddTask }) => {
  const {
    calendarConnected, scheduleCardMode, setScheduleCardMode, timelineFilter, setNewEventModalOpen,
    setNewEvMinute, setNewEvConfirmStep, setNewEvDate, todayCairoIso, tomorrowCairoIso,
  } = d;
  const isSchedule = isSplit || scheduleCardMode === 'schedule';
  const cue = useMemo(() => taskTabCue(d.dayTasks.tasks, todayCairoIso), [d.dayTasks.tasks, todayCairoIso]);

  const title = { today: 'جدول اليوم', tomorrow: 'جدول الغد', special: 'المميز', done: 'المنتهي' }[timelineFilter];
  const actions: ('event' | 'task')[] = [];
  if (isSchedule && calendarConnected) actions.push('event');
  if (isSplit || !isSchedule) actions.push('task');

  const addEvent = () => {
    setNewEvConfirmStep(false);
    setNewEvMinute('');
    setNewEvDate(timelineFilter === 'tomorrow' ? tomorrowCairoIso : todayCairoIso);
    setNewEventModalOpen(true);
  };

  const tab = (mode: 'schedule' | 'tasks', label: string) => {
    const active = scheduleCardMode === mode;
    return (
      <button
        type="button"
        role="tab"
        aria-selected={active}
        onClick={() => setScheduleCardMode(mode)}
        className={`px-2 sm:px-3 relative flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-xl py-1 text-xs md:text-sm cursor-pointer transition-colors whitespace-nowrap select-none ${active ? 'text-[var(--dr-aqua)] font-semibold' : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] [html.theme-sun_&]:hover:bg-[var(--sun-hover)]'}`}
      >
        {active && (
          <m.span
            layoutId="schedule-tasks-switch-pill"
            layoutDependency={scheduleCardMode}
            transition={{ type: 'spring', stiffness: 460, damping: 35 }}
            className="pointer-events-none absolute inset-0 rounded-xl bg-[var(--dr-aqua)]/12 border border-[var(--dr-aqua)]/25"
          />
        )}
        <span className="relative z-10">{label}</span>
        {mode === 'tasks' && <TasksTabCue cue={cue} active={active} />}
      </button>
    );
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 min-h-[44px] pb-3 border-b border-[var(--border-subtle)] [html.theme-sun_&]:border-[var(--sun-hairline)]">
      <h2 className="font-bold text-[var(--text-primary)] flex items-center min-w-0 truncate text-[15px] sm:text-base md:text-lg gap-1.5 sm:gap-2">
        {isSchedule ? (
          <Calendar strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
        ) : (
          <CheckSquare strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
        )}
        <span className="truncate">{!isSchedule ? 'المهام' : title}</span>
      </h2>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <AnimatePresence initial={false}>
          {actions.map((cta) => (
            <m.div
              key={cta}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={SCRUB_SPRING}
              className="flex"
            >
              <GlassButton
                variant="primary"
                size="sm"
                aria-label={cta === 'task' ? 'إضافة مهمة' : 'إضافة حدث'}
                title={cta === 'task' ? 'إضافة مهمة' : 'إضافة حدث'}
                onClick={cta === 'task' ? onAddTask : addEvent}
                className="min-h-[44px] min-w-[44px] whitespace-nowrap"
              >
                <Plus strokeWidth={2} className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">{cta === 'task' ? 'مهمة' : 'حدث'}</span>
              </GlassButton>
            </m.div>
          ))}
        </AnimatePresence>
        {canSplit && (
          <GlassButton
            variant={isSplit ? 'pill-active' : 'pill'}
            size="sm"
            aria-pressed={isSplit}
            aria-label="عرض الجدول والمهام معًا"
            title="عرض الجدول والمهام معًا"
            onClick={onToggleSplit}
            className="min-h-11 min-w-11"
          >
            <Columns2 strokeWidth={1.75} className="w-4 h-4" />
          </GlassButton>
        )}
        {!isSplit && (
          <div role="tablist" aria-label="عرض الجدول أو المهام" className="inline-flex items-center p-0.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] [html.theme-sun_&]:border-[var(--sun-hairline)]">
            {tab('schedule', 'الجدول')}
            {tab('tasks', 'المهام')}
          </div>
        )}
      </div>
    </div>
  );
};
