import React, { useMemo } from 'react';
import { Columns2, ListTodo, Plus } from 'lucide-react';
import { formatMinutes24h } from '../../engines/prayerEngine';
import { defaultEventStartMin } from '../eventSheet/defaultEventStartMin';
import { GlassButton } from '../ui/GlassButton';
import { SegmentPill, SteadyLabel } from '../ui/SegmentedTabs';
import { haptic } from '../../services/hapticBridge';
import { scheduleHeaderModel } from './scheduleHeaderModel';
import type { SplitPanel } from './useScheduleSplit';
import { taskTabCue } from '../tasks/taskViews';
import { TasksTabCue } from './TasksTabCue';
import type { DashboardController } from './useDashboardController';

interface Props {
  d: DashboardController;
  canSplit: boolean;
  panel: SplitPanel;
  onToggleSplit: () => void;
  onAddTask: () => void;
}

export const ScheduleCardHeader: React.FC<Props> = ({ d, canSplit, panel, onToggleSplit, onAddTask }) => {
  const {
    calendarConnected, scheduleCardMode, setScheduleCardMode, timelineFilter, setNewEventModalOpen,
    setNewEvHour12, setNewEvMinute, setNewEvPeriod, applyTime24To12hPicker,
    setNewEvConfirmStep, setNewEvDate, todayCairoIso, tomorrowCairoIso, nowMinutes, dayTimelineModel,
  } = d;
  const { splitOpen, addEvent, showTaskShortcut } = scheduleHeaderModel(canSplit, panel, scheduleCardMode, calendarConnected);
  const label = addEvent ? 'إضافة حدث' : 'إضافة مهمة';
  const cue = useMemo(() => taskTabCue(d.dayTasks.tasks, todayCairoIso), [d.dayTasks.tasks, todayCairoIso]);

  const openEvent = () => {
    setNewEvConfirmStep(false);
    const smartStart = defaultEventStartMin(nowMinutes, dayTimelineModel.wakeMin, dayTimelineModel.bedtimeMin);
    applyTime24To12hPicker(formatMinutes24h(smartStart), setNewEvHour12, setNewEvMinute, setNewEvPeriod);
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
        onClick={() => { if (!active) haptic('tick'); setScheduleCardMode(mode); }}
        className={`dr-press px-3 relative flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl py-1 text-[15px] leading-6 cursor-pointer transition-colors whitespace-nowrap select-none ${active ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)] hover:text-ink sun:hover:bg-[var(--sun-hover)]'}`}
      >
        {active && (
          <SegmentPill layoutId="schedule-tasks-switch-pill" layoutDependency={scheduleCardMode} className="rounded-[10px]" />
        )}
        <SteadyLabel active={active}>{label}</SteadyLabel>
        {mode === 'tasks' && <TasksTabCue cue={cue} active={active} />}
      </button>
    );
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 min-h-[44px]">
      {splitOpen ? (
        <h2 className="dr-phone-title text-lg font-bold text-ink">الجدول والمهام</h2>
      ) : (
        <div role="tablist" aria-label="الجدول والمهام" className="inline-flex items-center rounded-xl border border-hairline bg-well">
          {tab('schedule', 'الجدول')}
          {tab('tasks', 'المهام')}
        </div>
      )}
      <div className="flex shrink-0 items-center gap-2">
        <GlassButton
          variant="primary"
          size="sm"
          aria-label={label}
          title={label}
          onClick={addEvent ? openEvent : onAddTask}
          className="h-11 min-w-11 whitespace-nowrap"
        >
          <Plus strokeWidth={2} className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">{addEvent ? 'حدث' : 'مهمة'}</span>
        </GlassButton>
        {showTaskShortcut && (
          <GlassButton size="sm" aria-label="إضافة مهمة" title="إضافة مهمة" onClick={onAddTask} className="h-11 min-w-11">
            <ListTodo className="size-4" aria-hidden="true" />
            مهمة
          </GlassButton>
        )}
        {canSplit && (
          <GlassButton
            variant={splitOpen ? 'pill-active' : 'pill'}
            size="sm"
            aria-pressed={splitOpen}
            aria-label="عرض الجدول والمهام معًا"
            title="عرض الجدول والمهام معًا"
            onClick={onToggleSplit}
            className="h-11 min-w-11"
          >
            <Columns2 strokeWidth={1.75} className="w-4 h-4" />
          </GlassButton>
        )}
      </div>
    </header>
  );
};
