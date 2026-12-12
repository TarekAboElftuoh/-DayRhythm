import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cancelSnoozeTimersForTarget } from '../../app/alertSnoozeTimers';
import type { DayTimelineModel, DayTimelinePlacedItem } from '../../engines/rhythm/timelineTypes';
import type { DayTaskSchedulePatch } from '../../engines/rhythm/dayTaskTimeline';
import {
  buildCascadeTaskPatches,
  buildCascadeUndoTaskPatches,
  planCascadeReplan,
  type CascadeUndoSnapshot,
} from '../../engines/rhythm/cascadeReplan';
import type { DragMode } from '../../engines/rhythm/resizeClamp';
import { clampCascadeShift, DEFAULT_CASCADE_SHIFT_MIN } from '../../engines/rhythm/cascadeShift';
import type { CascadeUndoToastState } from './CascadeUndoToast';

const UNDO_TOAST_MS = 8000;

interface UseCascadeReplanParams {
  model: DayTimelineModel;
  nowMinutes: number;
  todayIso: string;
  tomorrowIso?: string;
  commitBlockChange: (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number; mode?: DragMode; scope: 'today' | 'permanent'; anchorOverride?: DayTimelinePlacedItem['anchor'] },
  ) => Promise<void>;
  onMoveToUnplaced?: (item: DayTimelinePlacedItem) => Promise<void> | void;
  onBatchPatchDayTasks?: (entries: ReadonlyArray<{ readonly id: string; readonly changes: DayTaskSchedulePatch }>) => void;
}

/** Coordinates cascade preview, apply, and single-step undo. */
export function useCascadeReplan({
  model, nowMinutes, todayIso, tomorrowIso, commitBlockChange, onMoveToUnplaced, onBatchPatchDayTasks,
}: UseCascadeReplanParams) {
  const [open, setOpen] = useState(false);
  const [shiftMin, setShiftMin] = useState(DEFAULT_CASCADE_SHIFT_MIN);
  const [isApplying, setIsApplying] = useState(false);
  const [undoToast, setUndoToast] = useState<CascadeUndoToastState | null>(null);
  const snapshotRef = useRef<CascadeUndoSnapshot | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearToast = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setUndoToast(null);
  }, []);

  useEffect(() => clearToast, [clearToast]);

  const openSheet = () => {
    if (isApplying) return;
    setShiftMin(DEFAULT_CASCADE_SHIFT_MIN);
    setOpen(true);
  };

  const changeShiftMin = (min: number) => {
    if (!isApplying) setShiftMin(clampCascadeShift(min));
  };

  const plan = useMemo(
    () => planCascadeReplan({
      placedBlocks: model.placedBlocks,
      lockedBlocks: model.lockedBlocks,
      nowMin: nowMinutes,
      bedtimeMin: model.bedtimeMin,
      wakeMin: model.wakeMin,
      todayIso,
      shiftMin,
    }),
    [model.placedBlocks, model.lockedBlocks, nowMinutes, model.bedtimeMin, model.wakeMin, todayIso, shiftMin],
  );

  const canCascade = plan.moves.length > 0 || plan.overflow.length > 0;

  const applyCascade = useCallback(async (overflowToTomorrow: boolean) => {
    if (isApplying || !canCascade) return;
    setIsApplying(true);
    try {
      const taskPatches = buildCascadeTaskPatches(plan, { todayIso, tomorrowIso, overflowToTomorrow });
      const batchHandledTasks = Boolean(onBatchPatchDayTasks && taskPatches.length > 0);
      if (batchHandledTasks) onBatchPatchDayTasks!(taskPatches);

      const ops: Promise<unknown>[] = [];
      for (const mv of plan.moves) {
        cancelSnoozeTimersForTarget({ blockId: mv.item.scheduleBlockId ?? mv.item.id, dayTaskId: mv.item.dayTaskId });
        if (batchHandledTasks && mv.item.dayTaskId) continue;
        ops.push(commitBlockChange(mv.item, { startMin: mv.nextStartMin, durationMin: mv.durationMin, scope: 'today' }));
      }
      for (const ov of plan.overflow) {
        cancelSnoozeTimersForTarget({ blockId: ov.item.scheduleBlockId ?? ov.item.id, dayTaskId: ov.item.dayTaskId });
        if (batchHandledTasks && ov.item.dayTaskId) continue;
        if (onMoveToUnplaced) ops.push(Promise.resolve(onMoveToUnplaced(ov.item)));
      }
      await Promise.all(ops);

      snapshotRef.current = plan.undoSnapshot;
      setOpen(false);
      clearToast();
      setUndoToast({ movedCount: plan.moves.length, overflowCount: plan.overflow.length });
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setUndoToast(null);
      }, UNDO_TOAST_MS);
    } finally {
      setIsApplying(false);
    }
  }, [isApplying, canCascade, plan, todayIso, tomorrowIso, onBatchPatchDayTasks, commitBlockChange, onMoveToUnplaced, clearToast]);

  const undoCascade = useCallback(async () => {
    const snap = snapshotRef.current;
    if (!snap || isApplying) return;
    snapshotRef.current = null;
    clearToast();
    setIsApplying(true);
    try {
      const taskPatches = buildCascadeUndoTaskPatches(snap, todayIso);
      const batchHandledTasks = Boolean(onBatchPatchDayTasks && taskPatches.length > 0);
      if (batchHandledTasks) onBatchPatchDayTasks!(taskPatches);

      const ops: Promise<unknown>[] = [];
      for (const e of snap.entries) {
        if (batchHandledTasks && e.item.dayTaskId) continue;
        ops.push(commitBlockChange(e.item, {
          startMin: e.prevStartMin,
          durationMin: e.prevDurationMin,
          scope: 'today',
          anchorOverride: e.prevAnchor,
        }));
      }
      await Promise.all(ops);
    } finally {
      setIsApplying(false);
    }
  }, [isApplying, clearToast, todayIso, onBatchPatchDayTasks, commitBlockChange]);

  return { open, setOpen, openSheet, shiftMin, setShiftMin: changeShiftMin, isApplying, plan, canCascade, undoToast, applyCascade, undoCascade };
}
