import { exactSlot, type DragMode } from '../engines/rhythm/resizeClamp';
import React, { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react';
import { formatMinutes24h } from '../engines/prayerEngine';
import { mapMinutesToHabitAnchor, type DayTimelinePlacedItem } from '../engines/lifeRhythmEngine';
import { isBlockingAnchor, SLEEP_TAIL_BLOCK_ID } from '../engines/rhythm/timelineTypes';
import {
  isBackgroundTimelineItem,
  type DayTimelineViewProps,
  type TimelineRenderNode,
} from './timeline/types';
import { UnplacedTray } from './timeline/UnplacedTray';
import { TimeGrid } from './timeline/TimeGrid';
import { TimelineFilterBar } from './timeline/TimelineFilterBar';
import { withSystemTasks } from './timeline/gridVisibility';
import { useRegisterGridDragStart } from './timeline/GridDragBridge';
import { UnplacedDragGhost } from './timeline/UnplacedDragGhost';
import { RippleShiftToast, useRippleToast } from './timeline/RippleShiftToast';
import { useCascadeReplan } from './timeline/useCascadeReplan';
import { useUnplacedTrayLayer } from './timeline/useUnplacedTrayLayer';
import { useShowSystemEvents, useTimelineViewMode } from './timeline/useTimelineViewMode';
import { TimelineNodes } from './timeline/TimelineNodes';
import { useHabitDragToast } from './timeline/useHabitDragToast';
import { useDeferredSheet } from './ui/useDeferredSheet';
import type { TimelineUndoEntry } from './timeline/useTimeGridKeyboard';
import { useTimelineKeyboardActions } from './timeline/useTimelineKeyboardActions';
import { CalendarDays } from 'lucide-react';
import { EmptyState } from './ui/EmptyState';
import type { RippleShiftChange } from './timeline/timelineRipple';
import { haptic } from '../services/hapticBridge';
import { cancelSnoozeTimersForTarget } from '../app/alertSnoozeTimers';
import { useBackPressHandler } from '../utils/useBackPressHandler';

export type { DayTimelineViewProps };

const loadBlockEditor = () => import('./timeline/BlockEditorSheet').then((m) => ({ default: m.BlockEditorSheet }));
const loadCascadeSheet = () => import('./timeline/CascadeReplanSheet').then((m) => ({ default: m.CascadeReplanSheet }));
const loadTimelineSheets = () => import('./timeline/TimelineSheets').then((m) => ({ default: m.TimelineSheets }));
const BlockEditorSheet = lazy(loadBlockEditor);
const CascadeReplanSheet = lazy(loadCascadeSheet);
const TimelineSheets = lazy(loadTimelineSheets);

// List view only: passed fixed anchors/system events are hidden visually while leaving data untouched.
const isPassedAnchorOrSystem = (node: TimelineRenderNode, nowMin: number): boolean => {
  if (node.kind !== 'locked' && (node.kind !== 'placed' || !isBackgroundTimelineItem(node.data))) return false;
  // A dose that is due but not taken stays on screen until it is logged.
  if (node.kind === 'locked' && node.data.med?.doses.some((d) => !d.taken)) return false;
  const { startMin, endMin } = node.data;
  return endMin === startMin ? startMin <= nowMin : endMin > startMin && endMin <= nowMin;
};

export const DayTimelineView: React.FC<DayTimelineViewProps & { listOnly?: boolean; renderToolbar?: (tools: React.ReactNode) => React.ReactNode; endOfDayNotice?: React.ReactNode }> = (props) => {
  const {
    model: rawModel, occupiedPlacedBlocks, prayers, plan, profile, todayIso, tomorrowIso, language, nowMinutes, isSyncingAutoPlace = false,
    onToggleBlockComplete, onToggleHabitToday, onToggleHabitLockMerge, onToggleDayTask, onConfirmAutoPlace,
    onCommitHabitMove, onCommitItemMove, onMoveToUnplaced, onRestoreItem, onDeleteEventBlock,
    onPostponeUnplaced, onSelectFreeGap, onDeleteDayTask, onBatchPatchDayTasks, calendarConnected, onUpdateEventDetails, listOnly = false, renderToolbar, endOfDayNotice,
  } = props;
  const [viewMode, setViewMode] = useTimelineViewMode(listOnly);
  const mode = listOnly ? 'list' : viewMode;
  const [showBackgroundEvents, setShowBackgroundEvents] = useShowSystemEvents();
  const [confirmSheetOpen, setConfirmSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DayTimelinePlacedItem | null>(null);
  const [isApplyingMove, setIsApplyingMove] = useState(false);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const rippleToast = useRippleToast();
  const { habitToast, showHabitToast, clearHabitToast } = useHabitDragToast();
  const undoStackRef = useRef<TimelineUndoEntry[]>([]);

  const viewModel = useMemo(() => withSystemTasks(rawModel, showBackgroundEvents), [rawModel, showBackgroundEvents]);

  const nodes = useMemo<TimelineRenderNode[]>(() => {
    const merged: TimelineRenderNode[] = [
      ...viewModel.lockedBlocks.filter((b) => showBackgroundEvents || isBlockingAnchor(b)).map((b) => ({ kind: 'locked' as const, sortMin: b.id === SLEEP_TAIL_BLOCK_ID ? -1 : (b.startMin - viewModel.wakeMin + 1440) % 1440, data: b })),
      ...viewModel.placedBlocks.filter((p) => showBackgroundEvents || !isBackgroundTimelineItem(p)).map((p) => ({ kind: 'placed' as const, sortMin: (p.startMin - viewModel.wakeMin + 1440) % 1440, data: p })),
    ];
    return merged.sort((a, b) => a.sortMin - b.sortMin);
  }, [viewModel.lockedBlocks, viewModel.placedBlocks, viewModel.wakeMin, showBackgroundEvents]);
  const listNodes = useMemo(() => nodes.filter((node) => !isPassedAnchorOrSystem(node, nowMinutes)), [nodes, nowMinutes]);

  const handleToggleShowBackground = useCallback(() => setShowBackgroundEvents((prev) => !prev), [setShowBackgroundEvents]);

  const handleToggleMovable = useCallback((item: DayTimelinePlacedItem) => {
    if (item.dayTaskId) { onToggleDayTask?.(item); return; }
    if (item.kind === 'habit' && item.habitId) { onToggleHabitToday?.(item.habitId); return; }
    if (item.scheduleBlockId) onToggleBlockComplete(item.scheduleBlockId);
  }, [onToggleDayTask, onToggleHabitToday, onToggleBlockComplete]);

  const handleCommitBlockChange = useCallback(async (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number; mode?: DragMode; scope: 'today' | 'permanent'; anchorOverride?: DayTimelinePlacedItem['anchor'] }
  ) => {
    const { startMin, durationMin, mode } = exactSlot(item, next);
    // A new start drops any snooze still aimed at the old one (drag, sheet save, nudge, ripple, undo).
    if (startMin !== item.startMin) cancelSnoozeTimersForTarget({ blockId: item.scheduleBlockId ?? item.id, dayTaskId: item.dayTaskId });
    if (item.kind === 'habit' && item.habit && onCommitHabitMove) {
      await onCommitHabitMove(item.habit, next.scope, { startMin, durationMin, mode, suggestedAnchor: next.anchorOverride ?? mapMinutesToHabitAnchor(startMin, prayers, plan) });
    } else if ((item.kind === 'task' || item.kind === 'event') && onCommitItemMove) {
      await onCommitItemMove(
        { kind: item.kind, title: item.title, durationMin, scheduleBlock: item.scheduleBlock, dayTaskId: item.dayTaskId },
        { startMin, time24: formatMinutes24h(startMin) }
      );
    }
  }, [onCommitHabitMove, onCommitItemMove, prayers, plan]);

  const pushUndo = useCallback((entry: TimelineUndoEntry) => {
    undoStackRef.current = [...undoStackRef.current.slice(-19), entry];
    setUndoCount(undoStackRef.current.length);
  }, []);

  const getPrevAnchor = useCallback((item: DayTimelinePlacedItem) => (
    item.habit ? (item.habit.dailyOverrides?.[todayIso]?.anchor ?? item.habit.anchor) : undefined
  ), [todayIso]);

  const handleUndo = useCallback(async () => {
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    setUndoCount(undoStackRef.current.length);
    rippleToast.clear();
    if (entry.type === 'drop') { await onMoveToUnplaced?.(entry.item); return; }
    if (entry.type === 'unplace') {
      await handleCommitBlockChange(entry.item, { startMin: entry.prevStartMin, durationMin: entry.prevDurationMin, scope: 'today', anchorOverride: entry.prevAnchor });
      return;
    }
    await Promise.all(entry.changes.map((c) => handleCommitBlockChange(c.item, { startMin: c.prevStartMin, durationMin: c.prevDurationMin, scope: 'today', anchorOverride: c.prevAnchor })));
  }, [rippleToast.clear, handleCommitBlockChange, onMoveToUnplaced]);

  const { gridHandleRef, placeableItems, externalDrag, trayProps, startExternalDrag } = useUnplacedTrayLayer({
    model: rawModel, language, dateIso: todayIso, nowMinutes, isSyncingAutoPlace, gridMode: mode === 'grid',
    commit: handleCommitBlockChange, onConfirmAutoPlace, onPostponeUnplaced, onEditItem: setEditingItem,
    onOpenAutoPlaceSheet: () => setConfirmSheetOpen(true),
    onCancelItem: (placed, item) => { if (item.kind === 'event') onDeleteEventBlock?.(placed); else handleToggleMovable(placed); },
    onDropped: (placed) => pushUndo({ type: 'drop', item: placed }),
  });

  const cascade = useCascadeReplan({
    model: rawModel, nowMinutes, todayIso, tomorrowIso,
    commitBlockChange: handleCommitBlockChange, onMoveToUnplaced, onBatchPatchDayTasks,
  });
  const mountBlockEditor = useDeferredSheet(loadBlockEditor, editingItem !== null);
  const mountCascadeSheet = useDeferredSheet(loadCascadeSheet, cascade.open || Boolean(cascade.undoToast));
  const mountTimelineSheets = useDeferredSheet(loadTimelineSheets, confirmSheetOpen || Boolean(habitToast));
  useRegisterGridDragStart(startExternalDrag);

  // The block editor registers its own back handler (useBlockEditorDraft).
  useBackPressHandler(confirmSheetOpen, () => { if (!isSyncingAutoPlace) setConfirmSheetOpen(false); }, 'sheet');

  useTimelineKeyboardActions({
    enabled: mode === 'grid' && !editingItem && !confirmSheetOpen,
    placedBlocks: rawModel.placedBlocks, lockedBlocks: rawModel.lockedBlocks,
    focusedItemId, canUndo: undoCount > 0, gridHandleRef, setFocusedItemId,
    pushUndo, getPrevAnchor, commit: handleCommitBlockChange, onMoveToUnplaced, onUndo: handleUndo,
  });

  const handleRippleShift = async (_anchor: DayTimelinePlacedItem, changes: RippleShiftChange[]) => {
    if (changes.length === 0 || isApplyingMove) return;
    setIsApplyingMove(true);
    try {
      pushUndo({ type: 'move', changes: changes.map((c) => ({ item: c.item, prevStartMin: c.prevStartMin, prevDurationMin: c.durationMin, prevAnchor: getPrevAnchor(c.item) })) });
      await Promise.all(changes.map((c) => handleCommitBlockChange(c.item, { startMin: c.nextStartMin, durationMin: c.durationMin, scope: 'today' })));
      setEditingItem(null);
      rippleToast.show(changes.length);
    } finally { setIsApplyingMove(false); }
  };

  const tools = !listOnly && (
    <TimelineFilterBar
      embedded={Boolean(renderToolbar)} listOnly={listOnly} viewMode={viewMode} language={language} onViewModeChange={setViewMode}
      showBackgroundEvents={showBackgroundEvents} onToggleBackground={handleToggleShowBackground}
      unplacedCount={rawModel.unplacedBlocks.length} onOpenAutoPlace={() => setConfirmSheetOpen(true)}
      canCascade={cascade.canCascade} onOpenCascade={() => { haptic('tick'); cascade.openSheet(); }}
    />
  );
  return (
    <>
      {renderToolbar ? renderToolbar(tools) : tools}
      <div className="mt-4 space-y-4" dir="rtl">
        {endOfDayNotice}
        {!listOnly && <UnplacedTray {...trayProps} />}
        {mode === 'grid' ? (
          <TimeGrid
            model={viewModel} language={language} nowMinutes={nowMinutes} showBackgroundEvents={showBackgroundEvents}
            onToggleBackgroundEvents={handleToggleShowBackground} onSelectFreeGap={onSelectFreeGap} onSelectActiveItem={setEditingItem}
            externalDrag={externalDrag}
            gridHandleRef={gridHandleRef} onFocusItem={setFocusedItemId}
            onCommitDragOrResize={(item, next) => {
              const { startMin, durationMin, mode } = exactSlot(item, next);
              const prevAnchor = getPrevAnchor(item);
              pushUndo({ type: 'move', changes: [{ item, prevStartMin: item.startMin, prevDurationMin: item.durationMin, prevAnchor }] });
              if (item.kind === 'habit' && item.habit && onCommitHabitMove && prevAnchor) {
                showHabitToast({ id: Date.now(), habit: item.habit, emoji: item.emoji, prevStartMin: item.startMin, prevDurationMin: item.durationMin, prevAnchor, nextStartMin: startMin, nextDurationMin: durationMin, mode, suggestedAnchor: mapMinutesToHabitAnchor(startMin, prayers, plan) });
              }
              return handleCommitBlockChange(item, { startMin, durationMin, mode, scope: 'today' });
            }}
          />
        ) : listNodes.length === 0 ? (
          !endOfDayNotice && <EmptyState icon={CalendarDays} title={listOnly ? 'لا عناصر منتهية اليوم' : 'لا مواعيد متبقية اليوم'} />
        ) : (
          <TimelineNodes nodes={listNodes} language={language} nowMinutes={nowMinutes} onToggleMovable={handleToggleMovable} onRestoreItem={onRestoreItem} onDeleteItem={onDeleteEventBlock} onEditItem={setEditingItem} />
        )}
        {mountTimelineSheets && (
          <Suspense fallback={null}>
            <TimelineSheets
              language={language}
              confirmSheetOpen={confirmSheetOpen} isSyncingAutoPlace={isSyncingAutoPlace} placeableItems={placeableItems}
              onCloseAutoPlace={() => setConfirmSheetOpen(false)}
              onApplyAutoPlace={async () => { if (placeableItems.length > 0 && !isSyncingAutoPlace) { await onConfirmAutoPlace(placeableItems); setConfirmSheetOpen(false); } }}
              habitToast={habitToast}
              onUndoHabitDrag={() => { if (habitToast && onCommitHabitMove) { void onCommitHabitMove(habitToast.habit, 'today', { startMin: habitToast.prevStartMin, durationMin: habitToast.prevDurationMin, suggestedAnchor: habitToast.prevAnchor, mode: 'resize' }); clearHabitToast(); } }}
              onPinHabitDrag={() => { if (habitToast && onCommitHabitMove) { void onCommitHabitMove(habitToast.habit, 'permanent', { startMin: habitToast.nextStartMin, durationMin: habitToast.nextDurationMin, suggestedAnchor: habitToast.suggestedAnchor, mode: habitToast.mode }); clearHabitToast(); } }}
            />
          </Suspense>
        )}
        {mountBlockEditor && (
          <Suspense fallback={null}>
            <BlockEditorSheet
              item={editingItem} model={rawModel} occupiedPlacedBlocks={occupiedPlacedBlocks} prayers={prayers} plan={plan} profile={profile} todayIso={todayIso} language={language} isSaving={isApplyingMove}
              onClose={() => setEditingItem(null)} onToggleComplete={handleToggleMovable} onToggleHabitLockMerge={onToggleHabitLockMerge} onRippleShiftFollowing={handleRippleShift} onDeleteEvent={onDeleteEventBlock}
              onMoveToUnplaced={onMoveToUnplaced} onDeleteDayTask={onDeleteDayTask} calendarConnected={calendarConnected} onUpdateEventDetails={onUpdateEventDetails}
              onSave={async (item, next) => { setIsApplyingMove(true); try { await handleCommitBlockChange(item, next); setEditingItem(null); } finally { setIsApplyingMove(false); } }}
            />
          </Suspense>
        )}
        <UnplacedDragGhost drag={externalDrag} />
        <RippleShiftToast count={rippleToast.count} onUndo={() => void handleUndo()} />
        {mountCascadeSheet && (
          <Suspense fallback={null}>
            <CascadeReplanSheet
              open={cascade.open} isApplying={cascade.isApplying} plan={cascade.plan} language={language} shiftMin={cascade.shiftMin} onShiftChange={cascade.setShiftMin}
              canPostponeTomorrow={Boolean(tomorrowIso)} onClose={() => cascade.setOpen(false)}
              onApply={cascade.applyCascade} undoToast={cascade.undoToast} onUndo={() => void cascade.undoCascade()}
            />
          </Suspense>
        )}
      </div>
    </>
  );
};
