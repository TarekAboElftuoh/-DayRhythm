import React from 'react';
import { DayTimelineView } from '../DayTimelineView';
import { MedDoseToggleContext } from '../timeline/MedDoseButtons';
import { isBackgroundTimelineItem } from '../timeline/types';
import { formatMinutes24h } from '../../engines/prayerEngine';
import { nextDayTaskCompleted, type DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { classifyTaskSound } from '../../engines/audioEngine';
import type { DashboardController } from './useDashboardController';

export const TodayScheduleList: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, prayers, blocks, onToggleComplete, onDeleteBlock, lifeProfile, dailyRhythmPlan, onTriggerTaskAlert, onToggleHabitToday, onToggleHabitLockMerge, todayCairoIso, isSyncingAutoPlace, setConfirmDeleteGoogleEv, setPendingTaskConfirmation, nowMinutes, dayTimelineModel, handleConfirmAutoPlace, handleCommitHabitMove, handleCommitTimelineItemMove, handleMoveTimelineItemToUnplaced, handlePostponeUnplaced,
    timelineFilter, restoreTimelineItem, dayTasks,
  } = d;
  // Always flip the LIVE store value: the timeline item may be a stale/filtered projection.
  const toggleDayTask = (item: DayTimelinePlacedItem) => {
    if (!item.dayTaskId) return;
    const next = nextDayTaskCompleted(dayTasks.tasks, item.dayTaskId);
    if (next !== null) dayTasks.patch(item.dayTaskId, { completed: next });
  };
  const completeTask = (item: DayTimelinePlacedItem) => {
    if (!item.googleTaskId) return;
    setPendingTaskConfirmation({
      operation: item.completed ? 'reopen' : 'complete',
      taskId: item.googleTaskId,
      taskListId: item.googleTaskListId,
      title: item.title,
    });
  };
  // Restore from المنتهي: make it active today, and clear its completion if it was really done.
  const restoreItem = (item: DayTimelinePlacedItem) => {
    restoreTimelineItem(item);
    if (item.dayTaskId) {
      if (dayTasks.tasks.find((t) => t.id === item.dayTaskId)?.completed) toggleDayTask(item);
      return;
    }
    if (item.habitId && item.habit?.completedDates.includes(todayCairoIso)) onToggleHabitToday?.(item.habitId);
    if (item.scheduleBlockId && item.scheduleBlock?.completed) onToggleComplete(item.scheduleBlockId, false);
    if (item.googleTaskId && item.googleTask?.status === 'completed') completeTask(item);
  };
  const dayDone = timelineFilter === 'today' && dayTimelineModel.unplacedBlocks.length === 0
    && dayTimelineModel.placedBlocks.every(isBackgroundTimelineItem);
  return (
    <MedDoseToggleContext.Provider value={d.onToggleMedication}>
    {dayDone && (
      <div role="status" dir="rtl" className="mt-3.5 rounded-xl border glass-card px-3.5 py-3 text-center text-xs">
        <div className="text-sm font-bold text-[var(--dr-aqua)]">اليوم انتهى</div>
        <div className="mt-0.5 text-zinc-400">مفيش مواعيد متبقية النهارده — تقدر تجهّز بكرة من تبويب «غداً».</div>
      </div>
    )}
    <DayTimelineView
      listOnly={timelineFilter === 'done'}
      model={dayTimelineModel}
      prayers={prayers}
      plan={dailyRhythmPlan}
      profile={lifeProfile}
      todayIso={todayCairoIso}
      language={language}
      nowMinutes={nowMinutes}
      isSyncingAutoPlace={isSyncingAutoPlace}
      onToggleBlockComplete={onToggleComplete}
      onToggleHabitToday={onToggleHabitToday}
      onToggleHabitLockMerge={onToggleHabitLockMerge}
      onCommitHabitMove={handleCommitHabitMove}
      onCommitItemMove={handleCommitTimelineItemMove}
      onMoveToUnplaced={handleMoveTimelineItemToUnplaced}
      onCompleteTask={completeTask}
      onToggleDayTask={toggleDayTask}
      onRestoreItem={timelineFilter === 'done' ? restoreItem : undefined}
      onTriggerAlert={(title, emoji) => {
        const cat = classifyTaskSound(title, emoji, false);
        onTriggerTaskAlert(emoji, cat);
      }}
      onDeleteEventBlock={(item: DayTimelinePlacedItem) => {
        if (item.googleEventId) {
          const blk = blocks.find((b) => b.id === item.scheduleBlockId);
          setConfirmDeleteGoogleEv({
            id: item.googleEventId,
            calendarId: item.googleCalendarId,
            calendarTitle: blk?.calendarTitle,
            summary: item.title,
            start: blk?.startIso ?? '',
            end: blk?.endIso ?? '',
            description: blk?.description ?? '',
          });
        } else if (item.scheduleBlockId) {
          onDeleteBlock(item.scheduleBlockId);
        }
      }}
      onConfirmAutoPlace={handleConfirmAutoPlace}
      onPostponeUnplaced={handlePostponeUnplaced}
      onSelectFreeGap={(gap) => {
        d.setNewEvConfirmStep(false);
        d.setNewEvDate(todayCairoIso);
        d.applyTime24To12hPicker(formatMinutes24h(gap.startMin), d.setNewEvHour12, d.setNewEvMinute, d.setNewEvPeriod);
        d.setNewEvDuration(5);
        d.setNewEventModalOpen(true);
      }}
    />
    </MedDoseToggleContext.Provider>
  );
};
