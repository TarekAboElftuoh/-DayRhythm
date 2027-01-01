import { shiftTasksToday } from '../../engines/rhythm/deferToday';
import React, { Suspense, lazy, useState } from 'react';
import { CalendarDays, FlaskConical, X } from 'lucide-react';
import { calendarAlertText } from '../../app/calendarAlertText';
import { AllDayChips } from './AllDayChips';
import { EmptyState } from '../ui/EmptyState';
import { ScheduleViewTools } from './ScheduleToolbarSlot';
import { GlassButton } from '../ui/GlassButton';
import { useDeferredSheet } from '../ui/useDeferredSheet';
import { DayTimelineView } from '../DayTimelineView';
import { MedDoseSheetContext, MedDoseToggleContext } from '../timeline/MedDoseButtons';
import { isBackgroundTimelineItem } from '../timeline/types';
import { nextDayTaskCompleted, type DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { classifyTaskSound } from '../../engines/audioEngine';
import type { DashboardController } from './useDashboardController';
import { useFreeGapPicker } from './useFreeGapPicker';

const loadFreeGapSheet = () => import('../timeline/FreeGapActionSheet').then((m) => ({ default: m.FreeGapActionSheet }));
const loadMedDoseSheet = () => import('../timeline/MedDoseSheet').then((m) => ({ default: m.MedDoseSheet }));
const FreeGapActionSheet = lazy(loadFreeGapSheet);
const MedDoseSheet = lazy(loadMedDoseSheet);

export const TodayScheduleList: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, prayers, blocks, onToggleComplete, onDeleteBlock, lifeProfile, dailyRhythmPlan, onTriggerTaskAlert, onToggleHabitToday, onToggleHabitLockMerge, todayCairoIso, isSyncingAutoPlace, setConfirmDeleteGoogleEv, nowMinutes, dayTimelineModel, handleConfirmAutoPlace, handleCommitHabitMove, handleCommitTimelineItemMove, handleMoveTimelineItemToUnplaced, handlePostponeUnplaced,
    timelineFilter, restoreTimelineItem, dayTasks, onDeleteDayTask, calendarConnected, handleUpdateEventDetails,
  } = d;
  const picker = useFreeGapPicker(nowMinutes);
  const [medBlockId, setMedBlockId] = useState<string | null>(null);
  const mountFreeGapSheet = useDeferredSheet(loadFreeGapSheet, picker.slot !== null);
  const mountMedDoseSheet = useDeferredSheet(loadMedDoseSheet, medBlockId !== null);
  const demoLabel = d.useOfflineDemo ? 'إنهاء العرض التجريبي' : 'عرض جدول تجريبي';
  const DemoIcon = d.useOfflineDemo ? X : FlaskConical;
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
  const { wakeMin, bedtimeMin, freeWindows, lockedBlocks } = dayTimelineModel;
  // Today's timeline starts at wake time. A bedtime after midnight belongs to tomorrow.
  const hasTimeLeft = ({ startMin, durationMin }: { startMin: number; durationMin: number }) =>
    (startMin < wakeMin ? startMin + 1440 : startMin) + Math.max(1, durationMin) > nowMinutes;
  const dayDone = timelineFilter === 'today' && bedtimeMin > wakeMin && nowMinutes >= bedtimeMin
    && !freeWindows.some(hasTimeLeft)
    && !lockedBlocks.some((block) => block.kind !== 'sleep' && hasTimeLeft(block))
    && dayTimelineModel.unplacedBlocks.length === 0
    && dayTimelineModel.placedBlocks.every(isBackgroundTimelineItem);
  const allDay = timelineFilter !== 'today' ? [] : blocks
    .filter((b) => b.isAllDay && !b.deleted && !b.completed && b.reflowStatus !== 'postponed_travel')
    .map((b) => ({ key: b.id, title: calendarAlertText(b).title }));
  return (
    <MedDoseToggleContext.Provider value={d.onToggleMedication}>
    <MedDoseSheetContext.Provider value={setMedBlockId}>
    <div>
    {allDay.length > 0 && <div className="mt-4"><AllDayChips items={allDay} /></div>}
    <DayTimelineView
      listOnly={timelineFilter === 'done'}
      renderToolbar={(tools) => (
        <ScheduleViewTools>
          {tools}
          {timelineFilter === 'today' && (d.useOfflineDemo || !calendarConnected) && (
            <GlassButton
                variant="pill" size="sm" onClick={d.onToggleOfflineDemo} aria-label={demoLabel} title={demoLabel}
                className="-order-1 h-11 min-w-11 whitespace-nowrap max-sm:w-11 max-sm:px-0"
              >
                <DemoIcon strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
                <span className="max-sm:hidden">{demoLabel}</span>
              </GlassButton>
          )}
        </ScheduleViewTools>
      )}
      endOfDayNotice={dayDone && (
        <EmptyState icon={CalendarDays} title="لا مواعيد متبقية اليوم" actionLabel="عرض الغد" onAction={() => d.setTimelineFilter('tomorrow')} />
      )}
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
      onBatchPatchDayTasks={(entries) => {
        const { patches, undo } = shiftTasksToday(dayTasks.tasks, entries, todayCairoIso);
        dayTasks.patchMany(patches);
        return () => dayTasks.patchMany(undo);
      }}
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
    </div>
    {mountFreeGapSheet && (
      <Suspense fallback={null}>
        <FreeGapActionSheet d={d} dateIso={todayCairoIso} slot={picker.slot} onClose={picker.closeGap} />
      </Suspense>
    )}
    {mountMedDoseSheet && (
      <Suspense fallback={null}>
        <MedDoseSheet blocks={lockedBlocks} openId={medBlockId} language={language} onClose={() => setMedBlockId(null)} />
      </Suspense>
    )}
    </MedDoseSheetContext.Provider>
    </MedDoseToggleContext.Provider>
  );
};
