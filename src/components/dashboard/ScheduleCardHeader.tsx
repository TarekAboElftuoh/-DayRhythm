import React, { useMemo } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { Calendar, CheckSquare, Columns2, Plus } from 'lucide-react';
import { chipClass } from '../lifeProfile/SettingsCard';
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

/** Title (right) · dynamic CTA + الجدول | المهام switch (left). Split View shows both panes, so switch and CTA hide. */
export const ScheduleCardHeader: React.FC<Props> = ({ d, canSplit, isSplit, onToggleSplit, onAddTask }) => {
  const {
    calendarConnected, scheduleCardMode, setScheduleCardMode, timelineFilter, setNewEventModalOpen,
    setNewEvMinute, setNewEvConfirmStep, setNewEvDate, todayCairoIso, tomorrowCairoIso,
  } = d;
  const isSchedule = isSplit || scheduleCardMode === 'schedule';
  const cue = useMemo(() => taskTabCue(d.dayTasks.tasks, todayCairoIso), [d.dayTasks.tasks, todayCairoIso]);

  const cta: 'task' | 'event' | null = isSplit
    ? null
    : scheduleCardMode === 'tasks'
      ? 'task'
      : calendarConnected
        ? 'event'
        : null;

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
        className={`relative min-h-[44px] min-w-0 sm:min-h-[30px] px-2.5 sm:px-3 py-1 rounded-xl text-xs md:text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap select-none ${
          active ? 'text-[var(--dr-aqua)] font-semibold' : 'text-zinc-400 hover:text-zinc-200'
        }`}
      >
        {active && (
          <m.span
            layoutId="schedule-tasks-switch-pill"
            transition={{ type: 'spring', stiffness: 460, damping: 35 }}
            className="absolute inset-0 rounded-xl bg-[var(--dr-aqua)]/12 border border-[var(--dr-aqua)]/25"
          />
        )}
        <span className="relative z-10">{label}</span>
        {mode === 'tasks' && <TasksTabCue cue={cue} active={active} />}
      </button>
    );
  };

  return (
    <div className={`flex flex-nowrap items-center justify-between gap-2 min-h-[44px] ${isSchedule ? 'pb-3 border-b border-[var(--border-subtle)]' : ''}`}>
      <h2 className={`font-bold text-white flex items-center min-w-0 truncate ${isSchedule ? 'text-[15px] sm:text-base md:text-lg gap-1.5 sm:gap-2' : 'text-sm gap-2'}`}>
        {isSchedule ? (
          <Calendar strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
        ) : (
          <CheckSquare strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
        )}
        <span className="truncate">{!isSchedule ? 'المهام' : timelineFilter === 'tomorrow' ? 'جدول غداً' : 'جدول اليوم'}</span>
      </h2>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <AnimatePresence initial={false}>
          {cta && (
            <m.div
              key="header-cta"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={SCRUB_SPRING}
              className="flex"
            >
              {cta === 'task' ? (
                <button
                  type="button"
                  aria-label="إضافة مهمة"
                  title="إضافة مهمة"
                  onClick={onAddTask}
                  className={`${chipClass(false)} flex min-w-11 items-center justify-center gap-1.5 whitespace-nowrap`}
                >
                  <Plus strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">مهمة</span>
                </button>
              ) : (
                <GlassButton
                  variant="primary"
                  size="sm"
                  aria-label="إضافة حدث"
                  title="إضافة حدث"
                  onClick={addEvent}
                  className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] whitespace-nowrap"
                >
                  <Plus strokeWidth={2} className="w-4 h-4" />
                  <span className="hidden sm:inline">حدث</span>
                </GlassButton>
              )}
            </m.div>
          )}
        </AnimatePresence>
        {canSplit && (
          <GlassButton
            variant={isSplit ? 'pill-active' : 'pill'}
            size="sm"
            aria-pressed={isSplit}
            aria-label="عرض الجدول والمهام معاً"
            title="عرض الجدول والمهام معاً"
            onClick={onToggleSplit}
            className="min-h-[36px] min-w-[36px]"
          >
            <Columns2 strokeWidth={1.75} className="w-4 h-4" />
          </GlassButton>
        )}
        {!isSplit && (
          <div role="tablist" aria-label="عرض الجدول أو المهام" className="inline-flex items-center p-0.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            {tab('schedule', 'الجدول')}
            {tab('tasks', 'المهام')}
          </div>
        )}
      </div>
    </div>
  );
};
