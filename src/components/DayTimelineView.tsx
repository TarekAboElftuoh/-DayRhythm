import { exactSlot, type DragMode } from '../engines/rhythm/resizeClamp';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { MotionMaxScope } from './ui/MotionMaxScope';
import { AlertTriangle, LayoutGrid, List, Undo2 } from 'lucide-react';
import { formatMinutes24h } from '../engines/prayerEngine';
import { formatDurationAr, mapMinutesToHabitAnchor, type DayTimelinePlacedItem } from '../engines/lifeRhythmEngine';
import { isBlockingAnchor } from '../engines/rhythm/timelineTypes';
import {
  isBackgroundTimelineItem,
  type DayTimelineViewProps,
  type TimelineRenderNode,
  toPlacedFromUnplaced,
  SPRING_SNAPPY,
  getStoredShowSystemEvents,
} from './timeline/types';
import { snapTo5 } from '../engines/rhythm/habitMovePatch';
import { mergedFlexiblePartners } from '../engines/rhythm/gridWalls';
import { BlockEditorSheet } from './timeline/BlockEditorSheet';
import { UnplacedTray } from './timeline/UnplacedTray';
import { TimeGrid, type TimeGridHandle } from './timeline/TimeGrid';
import { useTimelineViewMode } from './timeline/useTimelineViewMode';
import { TimelineNodes } from './timeline/TimelineNodes';
import { TimelineSheets } from './timeline/TimelineSheets';
import { useHabitDragToast } from './timeline/useHabitDragToast';
import { useTimeGridKeyboard, useUnplacedGridDrag, type TimelineUndoEntry } from './timeline/useTimeGridKeyboard';
import type { RippleShiftChange } from './timeline/timelineRipple';
import { haptic } from '../services/hapticBridge';

export type { DayTimelineViewProps };

// List view only: passed fixed anchors/system events are hidden visually while leaving data untouched.
const isPassedAnchorOrSystem = (node: TimelineRenderNode, nowMin: number): boolean => {
  if (node.kind !== 'locked' && (node.kind !== 'placed' || !isBackgroundTimelineItem(node.data))) return false;
  // A dose that is due but not taken stays on screen until it is logged.
  if (node.kind === 'locked' && node.data.med?.doses.some((d) => !d.taken)) return false;
  const { startMin, endMin } = node.data;
  return endMin === startMin ? startMin <= nowMin : endMin > startMin && endMin <= nowMin;
};

export const DayTimelineView: React.FC<DayTimelineViewProps & { listOnly?: boolean }> = (props) => {
  const {
    model, prayers, plan, profile, todayIso, language, nowMinutes, isSyncingAutoPlace = false,
    onToggleBlockComplete, onToggleHabitToday, onToggleHabitLockMerge, onCompleteTask, onToggleDayTask, onConfirmAutoPlace,
    onCommitHabitMove, onCommitItemMove, onMoveToUnplaced, onRestoreItem, onDeleteEventBlock,
    onPostponeUnplaced, onSelectFreeGap, listOnly = false,
  } = props;
  const [viewMode, setViewMode] = useTimelineViewMode(listOnly);
  const mode = listOnly ? 'list' : viewMode;
  const [showBackgroundEvents, setShowBackgroundEvents] = useState(getStoredShowSystemEvents());
  const [confirmSheetOpen, setConfirmSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DayTimelinePlacedItem | null>(null);
  const [isApplyingMove, setIsApplyingMove] = useState(false);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const [rippleToastCount, setRippleToastCount] = useState<number | null>(null);
  const { habitToast, showHabitToast, clearHabitToast } = useHabitDragToast();
  const gridHandleRef = useRef<TimeGridHandle | null>(null);
  const undoStackRef = useRef<TimelineUndoEntry[]>([]);
  const rippleTimerRef = useRef<number | null>(null);

  const nodes = useMemo<TimelineRenderNode[]>(() => {
    const merged: TimelineRenderNode[] = [
      ...model.lockedBlocks.filter((b) => showBackgroundEvents || isBlockingAnchor(b)).map((b) => ({ kind: 'locked' as const, sortMin: (b.startMin - model.wakeMin + 1440) % 1440, data: b })),
      ...model.placedBlocks.filter((p) => showBackgroundEvents || !isBackgroundTimelineItem(p)).map((p) => ({ kind: 'placed' as const, sortMin: (p.startMin - model.wakeMin + 1440) % 1440, data: p })),
    ];
    return merged.sort((a, b) => a.sortMin - b.sortMin);
  }, [model.lockedBlocks, model.placedBlocks, model.wakeMin, showBackgroundEvents]);

  const listNodes = useMemo(() => nodes.filter((node) => !isPassedAnchorOrSystem(node, nowMinutes)), [nodes, nowMinutes]);
  const placeableItems = useMemo(() => model.unplacedBlocks.filter((item) => item.suggestedSlot !== null), [model.unplacedBlocks]);

  const handleToggleShowBackground = useCallback(() => {
    setShowBackgroundEvents((prev) => {
      const next = !prev;
      try { localStorage.setItem('dayrhythm_show_system_events', String(next)); } catch {}
      return next;
    });
  }, []);

  const handleToggleMovable = useCallback((item: DayTimelinePlacedItem) => {
    if (item.dayTaskId) { onToggleDayTask?.(item); return; }
    if (item.kind === 'habit' && item.habitId) { onToggleHabitToday?.(item.habitId); return; }
    if (item.kind === 'task' && item.googleTaskId) { onCompleteTask?.(item); return; }
    if (item.scheduleBlockId) onToggleBlockComplete(item.scheduleBlockId);
  }, [onToggleDayTask, onToggleHabitToday, onCompleteTask, onToggleBlockComplete]);

  const handleCommitBlockChange = useCallback(async (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number; mode?: DragMode; scope: 'today' | 'permanent'; anchorOverride?: DayTimelinePlacedItem['anchor'] }
  ) => {
    const { startMin, durationMin, mode } = exactSlot(item, next);
    if (item.kind === 'habit' && item.habit && onCommitHabitMove) {
      await onCommitHabitMove(item.habit, next.scope, { startMin, durationMin, mode, suggestedAnchor: next.anchorOverride ?? mapMinutesToHabitAnchor(startMin, prayers, plan) });
    } else if ((item.kind === 'task' || item.kind === 'event') && onCommitItemMove) {
      await onCommitItemMove(
        { kind: item.kind, title: item.title, durationMin, googleTask: item.googleTask, scheduleBlock: item.scheduleBlock, dayTaskId: item.dayTaskId },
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

  const clearRippleToast = useCallback(() => {
    if (rippleTimerRef.current !== null) { window.clearTimeout(rippleTimerRef.current); rippleTimerRef.current = null; }
    setRippleToastCount(null);
  }, []);

  const handleUndo = useCallback(async () => {
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    setUndoCount(undoStackRef.current.length);
    clearRippleToast();
    if (entry.type === 'drop') { await onMoveToUnplaced?.(entry.item); return; }
    if (entry.type === 'unplace') {
      await handleCommitBlockChange(entry.item, { startMin: entry.prevStartMin, durationMin: entry.prevDurationMin, scope: 'today', anchorOverride: entry.prevAnchor });
      return;
    }
    await Promise.all(entry.changes.map((c) => handleCommitBlockChange(c.item, { startMin: c.prevStartMin, durationMin: c.prevDurationMin, scope: 'today', anchorOverride: c.prevAnchor })));
  }, [clearRippleToast, handleCommitBlockChange, onMoveToUnplaced]);

  const { unplacedDrag, startUnplacedDrag } = useUnplacedGridDrag(gridHandleRef, (unplacedItem, startMin, durationMin) => {
    const placed = toPlacedFromUnplaced(unplacedItem, startMin);
    pushUndo({ type: 'drop', item: placed });
    for (const p of mergedFlexiblePartners(placed, { startMin, durationMin }, model.placedBlocks)) void handleCommitBlockChange(p, { startMin: p.startMin, durationMin: p.durationMin, scope: 'today' });
    void handleCommitBlockChange(placed, { startMin, durationMin, scope: 'today' });
  });

  useEffect(() => () => { if (rippleTimerRef.current !== null) window.clearTimeout(rippleTimerRef.current); }, []);

  useEffect(() => {
    const onBackPress = (ev: Event) => {
      if (editingItem) { ev.preventDefault(); if (!isApplyingMove) setEditingItem(null); return; }
      if (confirmSheetOpen) { ev.preventDefault(); if (!isSyncingAutoPlace) setConfirmSheetOpen(false); }
    };
    window.addEventListener('dayrhythm:back-press', onBackPress);
    return () => window.removeEventListener('dayrhythm:back-press', onBackPress);
  }, [editingItem, isApplyingMove, confirmSheetOpen, isSyncingAutoPlace]);

  useTimeGridKeyboard({
    enabled: mode === 'grid' && !editingItem && !confirmSheetOpen,
    placedBlocks: model.placedBlocks,
    lockedBlocks: model.lockedBlocks,
    focusedItemId,
    canUndo: undoCount > 0,
    onNudgeItem: (item, nextStartMin) => {
      pushUndo({ type: 'move', changes: [{ item, prevStartMin: item.startMin, prevDurationMin: item.durationMin, prevAnchor: getPrevAnchor(item) }] });
      haptic('tick');
      void handleCommitBlockChange(item, { startMin: nextStartMin, durationMin: item.durationMin, scope: 'today' });
    },
    onUnplaceItem: (item) => {
      if (!onMoveToUnplaced) return;
      pushUndo({ type: 'unplace', item, prevStartMin: item.startMin, prevDurationMin: item.durationMin, prevAnchor: getPrevAnchor(item) });
      haptic('click');
      setFocusedItemId((prev) => (prev === item.id ? null : prev));
      void onMoveToUnplaced(item);
    },
    onUndo: () => { haptic('click'); void handleUndo(); },
    onJumpToNow: () => gridHandleRef.current?.scrollToNow(),
  });

  const handleRippleShift = async (_anchor: DayTimelinePlacedItem, changes: RippleShiftChange[]) => {
    if (changes.length === 0 || isApplyingMove) return;
    setIsApplyingMove(true);
    try {
      pushUndo({ type: 'move', changes: changes.map((c) => ({ item: c.item, prevStartMin: c.prevStartMin, prevDurationMin: c.durationMin, prevAnchor: getPrevAnchor(c.item) })) });
      await Promise.all(changes.map((c) => handleCommitBlockChange(c.item, { startMin: c.nextStartMin, durationMin: c.durationMin, scope: 'today' })));
      setEditingItem(null);
      clearRippleToast();
      setRippleToastCount(changes.length);
      rippleTimerRef.current = window.setTimeout(() => { rippleTimerRef.current = null; setRippleToastCount(null); }, 6000);
    } finally { setIsApplyingMove(false); }
  };

  if (listOnly && listNodes.length === 0) {
    return (
      <div role="status" dir="rtl" className="mt-3.5 rounded-xl border glass-card px-3.5 py-3 text-center text-xs text-[var(--text-muted)]">
        لا توجد عناصر منتهية اليوم
      </div>
    );
  }

  return (
    <MotionMaxScope>
      <div className="mt-3.5 space-y-4" dir="rtl">
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 rounded-xl border glass-card px-2.5 sm:px-3.5 py-2 text-xs">
          {!listOnly && (
            <div role="group" className="glass-pill inline-flex items-center p-0.5 text-[11px] sm:text-xs font-semibold shrink-0">
              {([['list', List, language === 'ar' ? 'عرض القائمة' : 'Today List'], ['grid', LayoutGrid, language === 'ar' ? 'الشبكة' : 'Edit in Grid']] as const).map(([viewKey, Icon, label]) => (
                <button
                  key={viewKey} type="button" aria-pressed={viewMode === viewKey} onClick={() => setViewMode(viewKey)}
                  className={`relative inline-flex items-center gap-1 sm:gap-1.5 rounded-full px-2 sm:px-3 py-1 max-sm:min-h-[40px] whitespace-nowrap cursor-pointer transition-colors ${viewMode === viewKey ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)] hover:text-white'}`}
                >
                  {viewMode === viewKey && <m.span layoutId="timeline-view-pill" transition={SPRING_SNAPPY} className="absolute inset-0 rounded-full glass-pill-active" />}
                  <Icon className="relative w-3.5 h-3.5 shrink-0" />
                  <span className="relative">{label}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {!listOnly && (
              <button type="button" aria-pressed={showBackgroundEvents} onClick={handleToggleShowBackground} className={`glass-pill inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 max-sm:min-h-[40px] whitespace-nowrap text-[11px] sm:text-xs font-medium cursor-pointer ${showBackgroundEvents ? 'text-[var(--dr-aqua)]' : ''}`}>
                <span>{language === 'ar' ? 'مواعيد النظام' : 'System items'}</span>
              </button>
            )}
            {model.unplacedBlocks.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmSheetOpen(true)}
                className="inline-flex max-sm:min-h-[40px] whitespace-nowrap cursor-pointer items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] sm:text-xs font-semibold text-amber-300"
              >
                <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0" /><span>تحتاج توظيف</span><span className="font-mono-tabular">· {model.unplacedBlocks.length}</span>
              </button>
            )}
          </div>
        </div>

        <UnplacedTray
          unplacedBlocks={model.unplacedBlocks} placeableCount={placeableItems.length} language={language} todayIso={todayIso} isSyncingAutoPlace={isSyncingAutoPlace}
          draggingItemId={unplacedDrag?.active ? unplacedDrag.item.id : null}
          onStartItemDrag={mode === 'grid' ? startUnplacedDrag : undefined}
          onOpenAutoPlaceSheet={() => setConfirmSheetOpen(true)} onAutoPlaceItem={(item) => void onConfirmAutoPlace([item])}
          onEditItem={(item) => setEditingItem(toPlacedFromUnplaced(item, snapTo5(nowMinutes)))}
          onCancelItem={(item) => { const placed = toPlacedFromUnplaced(item, nowMinutes); if (item.kind === 'event') onDeleteEventBlock?.(placed); else handleToggleMovable(placed); }}
          onPostponeItem={(item, targetIso) => void onPostponeUnplaced?.(item, targetIso)}
        />

        {mode === 'grid' ? (
          <TimeGrid
            model={model} language={language} nowMinutes={nowMinutes} showBackgroundEvents={showBackgroundEvents}
            onToggleBackgroundEvents={handleToggleShowBackground} onSelectFreeGap={onSelectFreeGap} onSelectActiveItem={setEditingItem}
            externalDrag={unplacedDrag?.active ? { item: unplacedDrag.item, clientX: unplacedDrag.clientX, clientY: unplacedDrag.clientY } : null}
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
        ) : (
          <TimelineNodes nodes={listNodes} language={language} nowMinutes={nowMinutes} onToggleMovable={handleToggleMovable} onRestoreItem={onRestoreItem} onDeleteItem={onDeleteEventBlock} onEditItem={setEditingItem} />
        )}

        <TimelineSheets
          language={language}
          confirmSheetOpen={confirmSheetOpen} isSyncingAutoPlace={isSyncingAutoPlace} placeableItems={placeableItems}
          onCloseAutoPlace={() => setConfirmSheetOpen(false)}
          onApplyAutoPlace={async () => { if (placeableItems.length > 0 && !isSyncingAutoPlace) { await onConfirmAutoPlace(placeableItems); setConfirmSheetOpen(false); } }}
          habitToast={habitToast}
          onUndoHabitDrag={() => { if (habitToast && onCommitHabitMove) { void onCommitHabitMove(habitToast.habit, 'today', { startMin: habitToast.prevStartMin, durationMin: habitToast.prevDurationMin, suggestedAnchor: habitToast.prevAnchor, mode: 'resize' }); clearHabitToast(); } }}
          onPinHabitDrag={() => { if (habitToast && onCommitHabitMove) { void onCommitHabitMove(habitToast.habit, 'permanent', { startMin: habitToast.nextStartMin, durationMin: habitToast.nextDurationMin, suggestedAnchor: habitToast.suggestedAnchor, mode: habitToast.mode }); clearHabitToast(); } }}
        />
        <BlockEditorSheet
          item={editingItem} model={model} prayers={prayers} plan={plan} profile={profile} todayIso={todayIso} language={language} isSaving={isApplyingMove}
          onClose={() => setEditingItem(null)} onToggleComplete={handleToggleMovable} onToggleHabitLockMerge={onToggleHabitLockMerge} onRippleShiftFollowing={handleRippleShift} onDeleteEvent={onDeleteEventBlock}
          onSave={async (item, next) => { setIsApplyingMove(true); try { await handleCommitBlockChange(item, next); setEditingItem(null); } finally { setIsApplyingMove(false); } }}
        />

        {unplacedDrag?.active && (
          <div style={{ left: `${unplacedDrag.clientX}px`, top: `${unplacedDrag.clientY - 28}px` }} className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 rounded-full border border-[#7FFFD4]/60 bg-[#040B09]/95 px-3 py-1.5 text-xs font-bold text-[var(--dr-aqua)] shadow-xl backdrop-blur-md">
            <span>{unplacedDrag.item.emoji}</span>
            <span className="max-w-[160px] truncate text-white">{unplacedDrag.item.title}</span>
            <span className="font-mono-tabular text-[var(--dr-aqua)]">{unplacedDrag.item.habit?.reminderOnly ? '🔔' : formatDurationAr(unplacedDrag.item.durationMin)}</span>
          </div>
        )}

        <AnimatePresence>
          {rippleToastCount !== null && (
            <m.div
              role="status" aria-live="polite" dir="rtl"
              initial={{ opacity: 0, y: 16, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: 12, x: '-50%' }}
              transition={SPRING_SNAPPY}
              className="fixed bottom-[calc(11.25rem+env(safe-area-inset-bottom))] sm:bottom-24 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-[#7FFFD4]/45 bg-[#040B09]/95 px-3.5 py-2 text-xs shadow-lg backdrop-blur-md"
            >
              <span className="font-medium text-zinc-100">تمت إزاحة {rippleToastCount} مواعيد +15د</span>
              <button type="button" onClick={() => { haptic('click'); void handleUndo(); }} className="inline-flex items-center gap-1 rounded-full bg-[#7FFFD4]/15 px-2.5 py-1 font-bold text-[var(--dr-aqua)] hover:bg-[#7FFFD4]/25 cursor-pointer">
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" /><span>تراجع</span>
              </button>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </MotionMaxScope>
  );
};
