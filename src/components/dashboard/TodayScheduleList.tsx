import React from 'react';
import { glassSurface } from '../ui/sheetTokens';
import { DayTimelineView } from '../DayTimelineView';
import { MedDoseToggleContext } from '../timeline/MedDoseButtons';
import { isBackgroundTimelineItem } from '../timeline/types';
import { nextDayTaskCompleted, type DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { classifyTaskSound } from '../../engines/audioEngine';
import { FreeGapActionSheet } from '../timeline/FreeGapActionSheet';
import type { DashboardController } from './useDashboardController';
import { useFreeGapPicker } from './useFreeGapPicker';

export const TodayScheduleList: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, prayers, blocks, onToggleComplete, onDeleteBlock, lifeProfile, dailyRhythmPlan, onTriggerTaskAlert, onToggleHabitToday, onToggleHabitLockMerge, todayCairoIso, isSyncingAutoPlace, setConfirmDeleteGoogleEv, nowMinutes, dayTimelineModel, handleConfirmAutoPlace, handleCommitHabitMove, handleCommitTimelineItemMove, handleMoveTimelineItemToUnplaced, handlePostponeUnplaced,
    timelineFilter, restoreTimelineItem, dayTasks, onDeleteDayTask, calendarConnected, handleUpdateEventDetails,
  } = d;
  const picker = useFreeGapPicker(nowMinutes);
  // Always flip the LIVE store value: the timeline item may be a stale/filtered projection.
  const toggleDayTask = (item: DayTimelinePlacedItem) => {
    if (!item.dayTaskId) return;
    const next = nextDayTaskCompleted(dayTasks.tasks, item.dayTaskId);
    if (next !== null) dayTasks.patch(item.dayTaskId, { completed: next });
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
  };
  const dayDone = timelineFilter === 'today' && dayTimelineModel.unplacedBlocks.length === 0
    && dayTimelineModel.placedBlocks.every(isBackgroundTimelineItem);
  return (
    <MedDoseToggleContext.Provider value={d.onToggleMedication}>
    {dayDone && (
      <div role="status" dir="rtl" className={`mt-3.5 rounded-xl border px-3.5 py-3 text-center text-xs ${glassSurface}`}>
        <div className="text-sm font-bold text-[var(--text-primary)]">اليوم انتهى</div>
        <div className="mt-0.5 text-[var(--text-muted)]">مفيش مواعيد متبقية النهارده — تقدر تجهّز بكرة من تبويب «غداً».</div>
      </div>
    )}
    <DayTimelineView
      listOnly={timelineFilter === 'done'}
      model={dayTimelineModel}
      occupiedPlacedBlocks={d.todayPlaced}
      prayers={prayers}
      plan={dailyRhythmPlan}
      profile={lifeProfile}
      todayIso={todayCairoIso}
      tomorrowIso={d.tomorrowCairoIso}
      language={language}
      nowMinutes={nowMinutes}
      isSyncingAutoPlace={isSyncingAutoPlace}
      onBatchPatchDayTasks={dayTasks.patchMany}
      onToggleBlockComplete={onToggleComplete}
      onToggleHabitToday={onToggleHabitToday}
      onToggleHabitLockMerge={onToggleHabitLockMerge}
      onCommitHabitMove={handleCommitHabitMove}
      onCommitItemMove={handleCommitTimelineItemMove}
      onMoveToUnplaced={handleMoveTimelineItemToUnplaced}
      onToggleDayTask={toggleDayTask}
      onDeleteDayTask={onDeleteDayTask}
      calendarConnected={calendarConnected}
      onUpdateEventDetails={handleUpdateEventDetails}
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
      onSelectFreeGap={picker.openGap}
    />
    <FreeGapActionSheet d={d} dateIso={todayCairoIso} slot={picker.slot} onClose={picker.closeGap} />
    </MedDoseToggleContext.Provider>
  );
};
