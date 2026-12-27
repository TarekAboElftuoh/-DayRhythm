import type { DynamicHabitAnchor } from '../../types/dayrhythm';
import type { DayTimelinePlacedItem } from '../../engines/rhythm/timelineTypes';
import { dayTaskCascadePatch } from '../../engines/rhythm/dayTaskTimeline';
import { cancelSnoozeTimersForTarget } from '../../app/alertSnoozeTimers';
import type { RippleShiftPreset } from './timelineRipple';
import type { DayTimelineViewProps } from './types';
import type { TimelineUndoEntry } from './useTimeGridKeyboard';

/** Applies a "defer what follows" tap to today only. Tasks go in one batch, so a repeating one keeps its own time. */
export function useRippleShift(p: {
  todayIso: string;
  isApplying: boolean;
  setIsApplying: (next: boolean) => void;
  commit: (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number; scope: 'today' }) => Promise<void>;
  onBatchPatchDayTasks: DayTimelineViewProps['onBatchPatchDayTasks'];
  getPrevAnchor: (item: DayTimelinePlacedItem) => DynamicHabitAnchor | undefined;
  pushUndo: (entry: TimelineUndoEntry) => void;
  onShifted: (count: number, shiftMin: number) => void;
}) {
  return async ({ changes, shiftMin }: RippleShiftPreset) => {
    if (changes.length === 0 || p.isApplying) return;
    p.setIsApplying(true);
    try {
      const tasks = p.onBatchPatchDayTasks ? changes.filter((c) => c.item.dayTaskId) : [];
      const others = changes.filter((c) => !tasks.includes(c));
      for (const { item } of tasks) cancelSnoozeTimersForTarget({ dayTaskId: item.dayTaskId });
      const undoTasks = tasks.length > 0
        ? p.onBatchPatchDayTasks?.(tasks.map((c) => ({ id: c.item.dayTaskId!, changes: dayTaskCascadePatch(p.todayIso, c.nextStartMin) })))
        : undefined;
      p.pushUndo({
        type: 'move',
        changes: others.map((c) => ({ item: c.item, prevStartMin: c.prevStartMin, prevDurationMin: c.durationMin, prevAnchor: p.getPrevAnchor(c.item) })),
        ...(undoTasks ? { undoTasks } : {}),
      });
      await Promise.all(others.map((c) => p.commit(c.item, { startMin: c.nextStartMin, durationMin: c.durationMin, scope: 'today' })));
      p.onShifted(changes.length, shiftMin);
    } finally { p.setIsApplying(false); }
  };
}
