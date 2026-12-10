import type React from 'react';
import type {
  CalendarActionProposal,
  CalendarExecutionResult,
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitDailyOverride,
  DynamicHabitStatus,
  GoogleTaskItem,
  HabitMagnet,
  ScheduleBlock,
  TaskActionProposal,
  TaskExecutionResult,
} from '../../types/dayrhythm';
import type { DayTimelinePlacedItem, DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import type { DragMode } from '../../engines/rhythm/resizeClamp';
import { buildHabitMovePatch } from '../../engines/rhythm/habitMovePatch';
import { dayTaskMovePatch, dayTaskUnplacePatch, type DayTaskSchedulePatch } from '../../engines/rhythm/dayTaskTimeline';
import { localMoveKey } from '../../engines/rhythm/localMoves';

export function useTimelineMoves({
  targetDate,
  calendarConnected,
  setIsSyncingAutoPlace,
  setAutoPlacedBlockStarts,
  setAutoPlacedBlockDurations,
  setUnplacedLocalBlockIds,
  onUpdateHabit,
  onExecuteCalendarActions,
  onExecuteTaskActions,
  onPatchDayTask,
  getDayTaskDurationMin,
}: {
  onPatchDayTask?: (id: string, changes: DayTaskSchedulePatch) => void;
  /** Stored length of a day task before this edit. */
  getDayTaskDurationMin?: (id: string) => number | undefined;
  /** The day being edited (YYYY-MM-DD): today or tomorrow. */
  targetDate: string;
  calendarConnected: boolean;
  setIsSyncingAutoPlace: React.Dispatch<React.SetStateAction<boolean>>;
  setAutoPlacedBlockStarts: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setAutoPlacedBlockDurations?: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setUnplacedLocalBlockIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onUpdateHabit?: (
    id: string,
    patch: {
      title: string;
      status: DynamicHabitStatus;
      anchor: DynamicHabitAnchor;
      durationMin: number;
      daysOfWeek?: number[];
      skipOnFasting?: boolean;
      dailyOverrides?: Record<string, DynamicHabitDailyOverride>;
      fixedTime24?: string;
      magnet?: HabitMagnet;
    }
  ) => void;
  onExecuteCalendarActions: (
    actions: CalendarActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[] }>;
  onExecuteTaskActions: (
    taskActions: TaskActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: TaskExecutionResult[] }>;
}) {
  // Local moves are keyed by date, so editing one day never shifts the same block on another.
  const keyOf = (id: string) => localMoveKey(targetDate, id);

  // Drops local auto-placed overrides for blocks whose time is now owned by the
  // source (Google Calendar) or that were moved back to unplaced, so a stale slot
  // (e.g. 5:00) can't keep overriding the block's real start/duration.
  const clearAutoPlacedFor = (blockIds: string[]) => {
    if (blockIds.length === 0) return;
    const ids = blockIds.map(keyOf);
    const drop = (prev: Record<string, number>) => {
      if (!ids.some((id) => id in prev)) return prev;
      const next = { ...prev };
      for (const id of ids) delete next[id];
      return next;
    };
    setAutoPlacedBlockStarts(drop);
    setAutoPlacedBlockDurations?.(drop);
  };

  const handleConfirmAutoPlace = async (items: DayTimelineUnplacedItem[]) => {
    if (items.length === 0) return;
    setIsSyncingAutoPlace(true);
    try {
      const calendarUpdates: CalendarActionProposal[] = [];
      const calendarBlockIds: string[] = [];
      const taskUpdates: TaskActionProposal[] = [];
      const localBlockMoves: Record<string, number> = {};
      const localBlockDurations: Record<string, number> = {};

      for (const item of items) {
        if (!item.suggestedSlot) continue;
        if (item.kind === 'habit' && item.habit) {
          // Same path as "اليوم فقط": a today-only override at the confirmed time, anchor untouched.
          handleCommitHabitMove(item.habit, 'today', {
            startMin: item.suggestedSlot.startMin,
            durationMin: item.durationMin,
            suggestedAnchor: item.suggestedSlot.suggestedAnchor ?? item.habit.anchor,
            mode: 'move',
          });
        } else if (item.kind === 'task' && item.googleTask) {
          const cleanedNotes = (item.googleTask.notes ?? '').replace(/(?:⏰|@)\s*\d{1,2}:\d{2}/g, '').trim();
          taskUpdates.push({
            operation: 'update',
            taskId: item.googleTask.id,
            taskListId: item.googleTask.taskListId,
            title: item.googleTask.title,
            notes: `${cleanedNotes ? `${cleanedNotes}\n` : ''}⏰ ${item.suggestedSlot.time24}`,
            dueDateIso: targetDate,
          });
        } else if (item.kind === 'event' && item.scheduleBlock) {
          if (item.scheduleBlock.googleEventId && calendarConnected && !item.scheduleBlock.isMidnightTail) {
            calendarBlockIds.push(item.scheduleBlock.id);
            calendarUpdates.push({
              operation: 'update',
              eventId: item.scheduleBlock.googleEventId,
              calendarId: item.scheduleBlock.googleCalendarId,
              title: item.title,
              dateIso: targetDate,
              startTime24: item.suggestedSlot.time24,
              durationMinutes: item.durationMin,
            });
          } else {
            localBlockMoves[keyOf(item.scheduleBlock.id)] = item.suggestedSlot.startMin;
            localBlockDurations[keyOf(item.scheduleBlock.id)] = item.durationMin;
          }
        }
      }

      if (Object.keys(localBlockMoves).length > 0) {
        setAutoPlacedBlockStarts((prev) => ({ ...prev, ...localBlockMoves }));
        setAutoPlacedBlockDurations?.((prev) => ({ ...prev, ...localBlockDurations }));
        setUnplacedLocalBlockIds((prev) => {
          const next = { ...prev };
          for (const k of Object.keys(localBlockMoves)) delete next[k];
          return next;
        });
      }
      if (calendarUpdates.length > 0) {
        await onExecuteCalendarActions(calendarUpdates);
        clearAutoPlacedFor(calendarBlockIds);
      }
      if (taskUpdates.length > 0) await onExecuteTaskActions(taskUpdates);
    } finally {
      setIsSyncingAutoPlace(false);
    }
  };

  const handleCommitHabitMove = async (
    habit: DynamicHabit,
    scope: 'today' | 'permanent',
    slot: { startMin: number; durationMin: number; suggestedAnchor: DynamicHabitAnchor; mode?: DragMode }
  ) => {
    if (!onUpdateHabit) return;
    onUpdateHabit(habit.id, buildHabitMovePatch(habit, scope, slot, targetDate));
  };

  const handleCommitTimelineItemMove = async (
    item: { kind: 'task' | 'event'; title: string; durationMin: number; googleTask?: GoogleTaskItem; scheduleBlock?: ScheduleBlock; dayTaskId?: string },
    slot: { startMin: number; time24: string }
  ) => {
    if (item.dayTaskId) {
      onPatchDayTask?.(item.dayTaskId, dayTaskMovePatch(targetDate, getDayTaskDurationMin?.(item.dayTaskId), item.durationMin, slot.time24));
      return;
    }
    setIsSyncingAutoPlace(true);
    try {
      if (item.kind === 'task' && item.googleTask) {
        const cleanedNotes = (item.googleTask.notes ?? '')
          .replace(/(?:⏰|@)\s*\d{1,2}:\d{2}/g, '')
          .replace(/⏱\s*\d{1,3}\s*(?:m|د)/g, '')
          .trim();
        const durTag = `⏱ ${Math.min(480, Math.max(5, Math.round(item.durationMin)))}m`;
        await onExecuteTaskActions([{
          operation: 'update', taskId: item.googleTask.id, taskListId: item.googleTask.taskListId,
          title: item.googleTask.title, notes: `${cleanedNotes ? `${cleanedNotes}\n` : ''}⏰ ${slot.time24} ${durTag}`, dueDateIso: targetDate,
        }]);
      } else if (item.kind === 'event' && item.scheduleBlock) {
        // A midnight tail is only part of its event: saving it would cut off the day before, so it moves locally.
        if (item.scheduleBlock.googleEventId && calendarConnected && !item.scheduleBlock.isMidnightTail) {
          await onExecuteCalendarActions([{
            operation: 'update', eventId: item.scheduleBlock.googleEventId, calendarId: item.scheduleBlock.googleCalendarId,
            title: item.title, dateIso: targetDate, startTime24: slot.time24, durationMinutes: item.durationMin,
          }]);
          clearAutoPlacedFor([item.scheduleBlock.id]);
        } else {
          const blkId = keyOf(item.scheduleBlock.id);
          setUnplacedLocalBlockIds((prev) => {
            if (!prev[blkId]) return prev;
            const next = { ...prev };
            delete next[blkId];
            return next;
          });
          setAutoPlacedBlockStarts((prev) => ({ ...prev, [blkId]: slot.startMin }));
          setAutoPlacedBlockDurations?.((prev) => ({ ...prev, [blkId]: item.durationMin }));
        }
      }
    } finally {
      setIsSyncingAutoPlace(false);
    }
  };

  /**
   * "ترحيل" for tasks (to targetIso) and habits (skip today). Events are locked in the UI: an event
   * flagged unplaced carries bedtime as its start, so its real time (needed for a calendar write) is lost.
   */
  const handlePostponeUnplaced = async (item: DayTimelineUnplacedItem, targetIso: string) => {
    if (item.kind === 'task' && item.googleTask) {
      const cleanedNotes = (item.googleTask.notes ?? '').replace(/(?:⏰|@)\s*\d{1,2}:\d{2}/g, '').trim();
      await onExecuteTaskActions([{
        operation: 'update', taskId: item.googleTask.id, taskListId: item.googleTask.taskListId,
        title: item.googleTask.title, notes: cleanedNotes, dueDateIso: targetIso,
      }]);
      return;
    }
    if (item.kind === 'habit' && item.habit && onUpdateHabit) {
      // Habits recur daily: skipping today's occurrence is the postpone; tomorrow's is untouched.
      const nextOverrides: Record<string, DynamicHabitDailyOverride> = {
        ...(item.habit.dailyOverrides ?? {}),
        [targetDate]: { unplaced: true, updatedAtMs: Date.now() },
      };
      onUpdateHabit(item.habit.id, {
        title: item.habit.title, status: item.habit.status, anchor: item.habit.anchor, durationMin: item.habit.durationMin,
        daysOfWeek: item.habit.daysOfWeek, skipOnFasting: item.habit.skipOnFasting, dailyOverrides: nextOverrides,
      });
    }
  };

  const handleMoveTimelineItemToUnplaced = async (item: DayTimelinePlacedItem) => {
    if (item.dayTaskId) { onPatchDayTask?.(item.dayTaskId, dayTaskUnplacePatch()); return; }
    if (item.kind === 'habit' && item.habit && onUpdateHabit) {
      const nextOverrides: Record<string, DynamicHabitDailyOverride> = {
        ...(item.habit.dailyOverrides ?? {}),
        [targetDate]: { unplaced: true, updatedAtMs: Date.now() },
      };
      onUpdateHabit(item.habit.id, {
        title: item.habit.title, status: item.habit.status, anchor: item.habit.anchor, durationMin: item.habit.durationMin,
        daysOfWeek: item.habit.daysOfWeek, skipOnFasting: item.habit.skipOnFasting, dailyOverrides: nextOverrides,
      });
      return;
    }
    if (item.kind === 'task' && item.googleTask) {
      const cleanedNotes = (item.googleTask.notes ?? '').replace(/(?:⏰|@)\s*\d{1,2}:\d{2}/g, '').trim();
      await onExecuteTaskActions([{
        operation: 'update', taskId: item.googleTask.id, taskListId: item.googleTask.taskListId,
        title: item.googleTask.title, notes: cleanedNotes, dueDateIso: targetDate,
      }]);
      return;
    }
    if (item.kind === 'event' && item.scheduleBlock) {
      setUnplacedLocalBlockIds((prev) => ({ ...prev, [keyOf(item.scheduleBlock!.id)]: true }));
      clearAutoPlacedFor([item.scheduleBlock!.id]);
    }
  };

  return { handleConfirmAutoPlace, handleCommitHabitMove, handleCommitTimelineItemMove, handleMoveTimelineItemToUnplaced, handlePostponeUnplaced };
}
