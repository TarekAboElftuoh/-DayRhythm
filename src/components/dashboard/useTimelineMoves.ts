import type React from 'react';
import type {
  CalendarActionProposal, CalendarExecutionResult, DynamicHabit, DynamicHabitAnchor, DynamicHabitDailyOverride,
  DynamicHabitStatus, HabitMagnet, ScheduleBlock, TaskActionProposal, TaskExecutionResult,
} from '../../types/dayrhythm';
import type { DayTimelinePlacedItem, DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import type { DragMode } from '../../engines/rhythm/resizeClamp';
import { buildHabitMovePatch } from '../../engines/rhythm/habitMovePatch';
import {
  dayTaskAutoPlacePatch, dayTaskMovePatch, dayTaskPostponePatch, dayTaskUnplacePatch, type DayTaskSchedulePatch,
} from '../../engines/rhythm/dayTaskTimeline';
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
  /** Unused since DayTasks own tasks; kept optional until WS-D removes the Google Tasks callers. */
  onExecuteTaskActions?: (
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
      const localBlockMoves: Record<string, number> = {};
      const localBlockDurations: Record<string, number> = {};

      for (const item of items) {
        if (!item.suggestedSlot) continue;
        if (item.dayTaskId) {
          // Time only: a point task stays a point.
          onPatchDayTask?.(item.dayTaskId, dayTaskAutoPlacePatch(targetDate, item.suggestedSlot.time24));
        } else if (item.kind === 'habit' && item.habit) {
          // Same path as "اليوم فقط": a today-only override at the confirmed time, anchor untouched.
          handleCommitHabitMove(item.habit, 'today', {
            startMin: item.suggestedSlot.startMin,
            durationMin: item.durationMin,
            suggestedAnchor: item.suggestedSlot.suggestedAnchor ?? item.habit.anchor,
            mode: 'move',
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
    item: { kind: 'task' | 'event'; title: string; durationMin: number; scheduleBlock?: ScheduleBlock; dayTaskId?: string },
    slot: { startMin: number; time24: string }
  ) => {
    if (item.dayTaskId) {
      onPatchDayTask?.(item.dayTaskId, dayTaskMovePatch(targetDate, getDayTaskDurationMin?.(item.dayTaskId), item.durationMin, slot.time24));
      return;
    }
    setIsSyncingAutoPlace(true);
    try {
      if (item.kind === 'event' && item.scheduleBlock) {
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

  /** Skips the habit's occurrence on the edited day; other days are untouched. */
  const skipHabitOnTargetDate = (habit: DynamicHabit) => {
    if (!onUpdateHabit) return;
    const dailyOverrides: Record<string, DynamicHabitDailyOverride> = {
      ...(habit.dailyOverrides ?? {}), [targetDate]: { unplaced: true, updatedAtMs: Date.now() },
    };
    onUpdateHabit(habit.id, {
      title: habit.title, status: habit.status, anchor: habit.anchor, durationMin: habit.durationMin,
      daysOfWeek: habit.daysOfWeek, skipOnFasting: habit.skipOnFasting, dailyOverrides,
    });
  };

  /**
   * "ترحيل" for DayTasks (to targetIso, untimed) and habits (skip the day). Events are locked in the UI: an event
   * flagged unplaced carries bedtime as its start, so its real time (needed for a calendar write) is lost.
   */
  const handlePostponeUnplaced = async (item: DayTimelineUnplacedItem, targetIso: string) => {
    if (item.dayTaskId) onPatchDayTask?.(item.dayTaskId, dayTaskPostponePatch(targetIso));
    else if (item.kind === 'habit' && item.habit) skipHabitOnTargetDate(item.habit);
  };

  const handleMoveTimelineItemToUnplaced = async (item: DayTimelinePlacedItem) => {
    if (item.dayTaskId) onPatchDayTask?.(item.dayTaskId, dayTaskUnplacePatch());
    else if (item.kind === 'habit' && item.habit) skipHabitOnTargetDate(item.habit);
    else if (item.kind === 'event' && item.scheduleBlock) {
      setUnplacedLocalBlockIds((prev) => ({ ...prev, [keyOf(item.scheduleBlock!.id)]: true }));
      clearAutoPlacedFor([item.scheduleBlock.id]);
    }
  };

  return { handleConfirmAutoPlace, handleCommitHabitMove, handleCommitTimelineItemMove, handleMoveTimelineItemToUnplaced, handlePostponeUnplaced };
}
