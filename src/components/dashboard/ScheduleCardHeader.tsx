import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { Calendar, CheckSquare, Columns2, Plus } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { SCRUB_SPRING } from '../ui/scrub/tokens';
import type { DashboardController } from './useDashboardController';

interface Props {
  d: DashboardController;
  canSplit: boolean;
  isSplit: boolean;
  onToggleSplit: () => void;
}

/** Title (right) · actions + الجدول | المهام switch (left). Split View shows both panes, so the switch is hidden. */
export const ScheduleCardHeader: React.FC<Props> = ({ d, canSplit, isSplit, onToggleSplit }) => {
  const {
    calendarConnected, scheduleCardMode, setScheduleCardMode, timelineFilter, openTasksCount, setNewEventModalOpen,
    setNewEvMinute, setNewEvConfirmStep, setNewEvDate, todayCairoIso, tomorrowCairoIso,
  } = d;
  const isSchedule = isSplit || scheduleCardMode === 'schedule';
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
        className={`relative min-h-[40px] min-w-0 sm:min-h-[30px] px-2.5 sm:px-3 py-1 rounded-xl text-xs md:text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap select-none ${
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
        {mode === 'tasks' && openTasksCount > 0 && (
          <span className={`relative z-10 px-1.5 py-0.2 rounded-full text-xs font-mono-tabular font-bold ${active ? 'bg-[var(--dr-aqua)]/25 text-[var(--dr-aqua)]' : 'bg-white/[0.08] text-zinc-300'}`}>
            {openTasksCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="flex flex-nowrap items-center justify-between gap-2 min-h-[44px] pb-3 border-b border-[var(--border-subtle)]">
      <h2 className="text-[15px] sm:text-base md:text-lg font-bold text-white flex items-center gap-1.5 sm:gap-2 min-w-0 truncate">
        {isSchedule ? (
          <Calendar strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
        ) : (
          <CheckSquare strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
        )}
        <span className="truncate">{!isSchedule ? 'المهام' : timelineFilter === 'tomorrow' ? 'جدول غداً' : 'جدول اليوم'}</span>
        {!isSchedule && <span className="font-mono-tabular text-xs font-medium text-zinc-500 shrink-0">· {openTasksCount}</span>}
      </h2>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <AnimatePresence initial={false}>
          {isSchedule && calendarConnected && (
            <m.div
              key="add-event"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={SCRUB_SPRING}
              className="flex"
            >
              <GlassButton variant="primary" size="sm" aria-label="إضافة حدث" title="إضافة حدث" onClick={addEvent} className="min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] whitespace-nowrap">
                <Plus strokeWidth={2} className="w-4 h-4" />
                <span className="hidden sm:inline">حدث</span>
              </GlassButton>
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
