import type React from 'react';
import type {
  CalendarActionProposal, CalendarExecutionResult, DynamicHabit, DynamicHabitAnchor, DynamicHabitDailyOverride,
  DynamicHabitStatus, HabitMagnet, ScheduleBlock,
} from '../../types/dayrhythm';
import type { DayTimelinePlacedItem, DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import type { DragMode } from '../../engines/rhythm/resizeClamp';
import { savedEventMinutes } from '../../engines/rhythm/eventOnDate';
import { buildHabitMovePatch } from '../../engines/rhythm/habitMovePatch';
import { habitRestorePatch } from '../../engines/rhythm/habitRestorePatch';
import {
  dayTaskAutoPlacePatch, dayTaskMovePatch, dayTaskPostponePatch, dayTaskUnplacePatch, type DayTaskSchedulePatch,
} from '../../engines/rhythm/dayTaskTimeline';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { setLocalEventDetails } from '../../app/localBlockMovesStore';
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
  showToast,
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
  showToast?: (message: string, tone: 'warning') => void;
  onExecuteCalendarActions: (
    actions: CalendarActionProposal[], options?: { silent?: true }
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[]; queued?: boolean }>;
}) {
  // Keyed by date, so editing one day never shifts the same block on another.
  const keyOf = (id: string) => localMoveKey(targetDate, id);

  const clearAutoPlacedFor = (blockIds: string[], starts?: Record<string, number>, durations?: Record<string, number>) => {
    const drop = (expected?: Record<string, number>) => (prev: Record<string, number>) => {
      const keys = blockIds.map(keyOf).filter((key) => key in prev && (!expected || expected[key] === prev[key]));
      if (!keys.length) return prev;
      const next = { ...prev };
      for (const key of keys) delete next[key];
      return next;
    };
    setAutoPlacedBlockStarts(drop(starts));
    setAutoPlacedBlockDurations?.(drop(durations));
  };

  const handleConfirmAutoPlace = async (items: DayTimelineUnplacedItem[]) => {
    if (items.length === 0) return;
    setIsSyncingAutoPlace(true);
    try {
      const calendarUpdates: CalendarActionProposal[] = [];
      const calendarBlockIds: string[] = [];
      const [localBlockMoves, localBlockDurations]: Array<Record<string, number>> = [{}, {}];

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
              preserveTitle: true,
              dateIso: targetDate,
              startTime24: item.suggestedSlot.time24,
              durationMinutes: savedEventMinutes(item.scheduleBlock, item.durationMin),
            });
          }
          localBlockMoves[keyOf(item.scheduleBlock.id)] = item.suggestedSlot.startMin;
          localBlockDurations[keyOf(item.scheduleBlock.id)] = item.durationMin;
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
        await syncCalendarMoves(calendarUpdates, calendarBlockIds, localBlockMoves, localBlockDurations);
      }
    } finally {
      setIsSyncingAutoPlace(false);
    }
  };

  const handleCommitHabitMove = async (
    habit: DynamicHabit,
    scope: 'today' | 'permanent',
    slot: { startMin: number; durationMin: number; suggestedAnchor: DynamicHabitAnchor; mode?: DragMode; restore?: true }
  ) => {
    onUpdateHabit?.(habit.id, slot.restore ? habitRestorePatch(habit) : buildHabitMovePatch(habit, scope, slot, targetDate));
  };

  const syncCalendarMoves = async (
    actions: CalendarActionProposal[], ids: string[], starts: Record<string, number>, durations: Record<string, number>
  ) => {
    try {
      const result = await onExecuteCalendarActions(actions, { silent: true });
      if (!result.googleSynced && !result.queued) throw new Error('Calendar move was not synced');
      clearAutoPlacedFor(ids, starts, durations);
    } catch {
      showToast?.('تم نقل الموعد محلياً وتعذرت مزامنته مع Google Calendar', 'warning');
    }
  };

  const handleCommitTimelineItemMove = async (
    item: Pick<DayTimelinePlacedItem, 'title' | 'durationMin' | 'scheduleBlock' | 'dayTaskId' | 'prayerAnchor'> & { kind: 'task' | 'event' },
    slot: { startMin: number; time24: string }
  ) => {
    if (item.dayTaskId) {
      const patch = dayTaskMovePatch(targetDate, getDayTaskDurationMin?.(item.dayTaskId), item.durationMin, slot.time24);
      onPatchDayTask?.(item.dayTaskId, item.prayerAnchor ? { ...patch, prayerAnchor: item.prayerAnchor } : patch);
      return;
    }
    const block = item.scheduleBlock;
    if (item.kind !== 'event' || !block) return;
    const key = keyOf(block.id);
    setUnplacedLocalBlockIds((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setAutoPlacedBlockStarts((prev) => ({ ...prev, [key]: slot.startMin }));
    setAutoPlacedBlockDurations?.((prev) => ({ ...prev, [key]: item.durationMin }));

    // A midnight tail can move locally without shortening the preceding day's event.
    if (!calendarConnected || !block.googleEventId || block.isMidnightTail) return;
    setIsSyncingAutoPlace(true);
    try {
      await syncCalendarMoves([{
        operation: 'update', eventId: block.googleEventId, calendarId: block.googleCalendarId,
        title: item.title, preserveTitle: true, dateIso: targetDate, startTime24: slot.time24, durationMinutes: savedEventMinutes(block, item.durationMin),
      }], [block.id], { [key]: slot.startMin }, { [key]: item.durationMin });
    } finally {
      setIsSyncingAutoPlace(false);
    }
  };

  const handleUpdateEventDetails = async (
    item: Pick<DayTimelinePlacedItem, 'kind' | 'title' | 'scheduleBlock' | 'googleEventId' | 'googleCalendarId'>,
    details: { title: string; description?: string }
  ): Promise<boolean> => {
    if (item.kind !== 'event' || !details.title.trim()) return false;
    const { emoji } = splitLeadingEmoji(item.title, '');
    const entered = splitLeadingEmoji(details.title, '');
    const title = emoji && entered.emoji !== emoji ? `${emoji} ${details.title.trim()}` : details.title.trim();
    const eventId = item.googleEventId ?? item.scheduleBlock?.googleEventId;
    if (!eventId && item.scheduleBlock) {
      setLocalEventDetails(keyOf(item.scheduleBlock.id), { title, description: details.description ?? item.scheduleBlock.description ?? '' });
      return true;
    }
    if (!eventId) return false;
    try {
      const result = await onExecuteCalendarActions([{
        operation: 'update', eventId, calendarId: item.googleCalendarId ?? item.scheduleBlock?.googleCalendarId,
        title, description: details.description,
      }], { silent: true });
      if (result.googleSynced || result.queued) return true;
    } catch { /* the editor can retry the same draft */ }
    showToast?.('تعذر تحديث تفاصيل الموعد في Google Calendar', 'warning');
    return false;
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

  return { handleConfirmAutoPlace, handleCommitHabitMove, handleCommitTimelineItemMove, handleMoveTimelineItemToUnplaced, handlePostponeUnplaced, handleUpdateEventDetails };
}
