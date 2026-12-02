import React, { useCallback, useMemo, useState } from 'react';
import { m } from 'framer-motion';
import { MotionMaxScope } from './ui/MotionMaxScope';
import { AlertTriangle, LayoutGrid, List } from 'lucide-react';
import { formatMinutes24h } from '../engines/prayerEngine';
import {
  mapMinutesToHabitAnchor,
  type DayTimelinePlacedItem,
  type DayTimelineUnplacedItem,
} from '../engines/lifeRhythmEngine';
import { isBlockingAnchor } from '../engines/rhythm/timelineTypes';
import {
  isBackgroundTimelineItem,
  type DayTimelineViewProps,
  type PendingMoveConfirmation,
  type TimelineRenderNode,
  toPlacedFromUnplaced,
  SPRING_SNAPPY,
} from './timeline/types';
import { snapTo5 } from '../engines/rhythm/habitMovePatch';
import { BlockEditorSheet } from './timeline/BlockEditorSheet';
import { UnplacedTray } from './timeline/UnplacedTray';
import { TimeGrid } from './timeline/TimeGrid';
import { TimelineNodes } from './timeline/TimelineNodes';
import { TimelineSheets } from './timeline/TimelineSheets';
import { useHabitDragToast } from './timeline/useHabitDragToast';

export type { DayTimelineViewProps };

const getStoredShowSystemEvents = (): boolean => {
  try {
    const stored = localStorage.getItem('dayrhythm_show_system_events');
    return stored === null ? true : stored === 'true';
  } catch {
    return true;
  }
};

// List view only: a fixed anchor or system event that has already ended is hidden (visual only, data untouched).
// Items crossing midnight (e.g. sleep 23:00→06:00) never end inside the same day, so they are kept.
const isPassedAnchorOrSystem = (node: TimelineRenderNode, nowMin: number): boolean => {
  if (node.kind === 'locked') {
    if (node.data.endMin === node.data.startMin) return node.data.startMin <= nowMin;
    return node.data.endMin > node.data.startMin && node.data.endMin <= nowMin;
  }
  if (node.kind === 'placed') {
    if (!isBackgroundTimelineItem(node.data)) return false;
    if (node.data.endMin === node.data.startMin) return node.data.startMin <= nowMin;
    return node.data.endMin > node.data.startMin && node.data.endMin <= nowMin;
  }
  return false;
};

export const DayTimelineView: React.FC<DayTimelineViewProps & { listOnly?: boolean }> = (props) => {
  const {
    model, prayers, plan, profile, todayIso, language, nowMinutes,
    isSyncingAutoPlace = false, onToggleBlockComplete, onToggleHabitToday, onCompleteTask, onToggleDayTask,
    onConfirmAutoPlace, onCommitHabitMove, onCommitItemMove, onRestoreItem, onDeleteEventBlock, onPostponeUnplaced,
    onSelectFreeGap, listOnly = false,
  } = props;
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  // المنتهي is list-only: the switcher is hidden and the stored viewMode is left untouched.
  const mode = listOnly ? 'list' : viewMode;
  const [showBackgroundEvents, setShowBackgroundEvents] = useState(getStoredShowSystemEvents());
  const [confirmSheetOpen, setConfirmSheetOpen] = useState(false);
  const [pendingMove, setPendingMove] = useState<PendingMoveConfirmation | null>(null);
  const [editingItem, setEditingItem] = useState<DayTimelinePlacedItem | null>(null);
  const [isApplyingMove, setIsApplyingMove] = useState(false);
  const { habitToast, showHabitToast, clearHabitToast } = useHabitDragToast();

  const nodes = useMemo<TimelineRenderNode[]>(() => {
    const merged: TimelineRenderNode[] = [
      ...model.lockedBlocks
        .filter((b) => showBackgroundEvents || isBlockingAnchor(b))
        .map((b) => ({ kind: 'locked' as const, sortMin: (b.startMin - model.wakeMin + 1440) % 1440, data: b })),
      ...model.placedBlocks
        .filter((p) => showBackgroundEvents || !isBackgroundTimelineItem(p))
        .map((p) => ({ kind: 'placed' as const, sortMin: (p.startMin - model.wakeMin + 1440) % 1440, data: p })),
    ];
    merged.sort((a, b) => a.sortMin - b.sortMin);
    return merged;
  }, [model.lockedBlocks, model.placedBlocks, model.wakeMin, showBackgroundEvents]);

  const listNodes = useMemo(
    () => nodes.filter((node) => !isPassedAnchorOrSystem(node, nowMinutes)),
    [nodes, nowMinutes]
  );

  const placeableItems = useMemo(
    () => model.unplacedBlocks.filter((item) => item.suggestedSlot !== null),
    [model.unplacedBlocks]
  );

  const handleToggleShowBackground = useCallback(() => {
    setShowBackgroundEvents((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('dayrhythm_show_system_events', String(next));
      } catch {}
      return next;
    });
  }, []);

  const handleToggleMovable = useCallback((item: DayTimelinePlacedItem) => {
    if (item.dayTaskId) { onToggleDayTask?.(item); return; }
    if (item.kind === 'habit' && item.habitId) { onToggleHabitToday?.(item.habitId); return; }
    if (item.kind === 'task' && item.googleTaskId) { onCompleteTask?.(item); return; }
    if (item.scheduleBlockId) onToggleBlockComplete(item.scheduleBlockId);
  }, [onToggleDayTask, onToggleHabitToday, onCompleteTask, onToggleBlockComplete]);

  const handleApplyAutoPlace = async () => {
    if (placeableItems.length === 0 || isSyncingAutoPlace) return;
    await onConfirmAutoPlace(placeableItems);
    setConfirmSheetOpen(false);
  };

  const handleAutoPlaceOne = (item: DayTimelineUnplacedItem) => {
    void onConfirmAutoPlace([item]);
  };

  const handleEditUnplaced = (item: DayTimelineUnplacedItem) => {
    setEditingItem(toPlacedFromUnplaced(item, snapTo5(nowMinutes)));
  };

  // Cancel on an unplaced event deletes it (it was wrongly routed through the done-toggle, which marked it completed).
  const handleCancelUnplaced = (item: DayTimelineUnplacedItem) => {
    const placed = toPlacedFromUnplaced(item, nowMinutes);
    if (item.kind === 'event') { onDeleteEventBlock?.(placed); return; }
    handleToggleMovable(placed);
  };

  const handlePostponeUnplacedItem = (item: DayTimelineUnplacedItem, targetIso: string) => {
    void onPostponeUnplaced?.(item, targetIso);
  };

  const handleCommitBlockChange = async (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number; scope: 'today' | 'permanent' }
  ) => {
    const startMin = snapTo5(next.startMin);
    const durationMin =
      item.dayTaskId && next.durationMin === 0 ? 0 : Math.max(5, Math.round(next.durationMin / 5) * 5);
    if (item.kind === 'habit' && item.habit && onCommitHabitMove) {
      const suggestedAnchor = mapMinutesToHabitAnchor(startMin, prayers, plan);
      await onCommitHabitMove(item.habit, next.scope, {
        startMin,
        durationMin,
        suggestedAnchor,
      });
    } else if ((item.kind === 'task' || item.kind === 'event') && onCommitItemMove) {
      await onCommitItemMove(
        {
          kind: item.kind,
          title: item.title,
          durationMin,
          googleTask: item.googleTask,
          scheduleBlock: item.scheduleBlock,
          dayTaskId: item.dayTaskId,
        },
        { startMin, time24: formatMinutes24h(startMin) }
      );
    }
  };

  const handleCommitPendingMove = async (scope: 'today' | 'permanent') => {
    if (!pendingMove || isApplyingMove) return;
    setIsApplyingMove(true);
    try {
      const { target, startMin, time24, suggestedAnchor } = pendingMove;
      if (target.kind === 'habit' && target.habit && onCommitHabitMove) {
        await onCommitHabitMove(target.habit, scope, { startMin, durationMin: target.durationMin, suggestedAnchor });
      } else if ((target.kind === 'task' || target.kind === 'event') && onCommitItemMove) {
        await onCommitItemMove({ kind: target.kind, title: target.title, durationMin: target.durationMin, googleTask: target.googleTask, scheduleBlock: target.scheduleBlock, dayTaskId: target.dayTaskId }, { startMin, time24 });
      }
      setPendingMove(null);
    } finally {
      setIsApplyingMove(false);
    }
  };

  return (
    <MotionMaxScope>
      <div className="mt-3.5 space-y-4" dir="rtl">
      <div className="flex items-center justify-between gap-2 rounded-xl border glass-card px-3.5 py-2.5 text-xs">
        {!listOnly && (
        <div role="group" className="glass-pill inline-flex items-center p-0.5 text-xs font-semibold">
          {([
            ['list', List, language === 'ar' ? 'عرض القائمة' : 'Today List'],
            ['grid', LayoutGrid, language === 'ar' ? 'الشبكة' : 'Edit in Grid'],
          ] as const).map(([viewKey, Icon, label]) => (
            <button
              key={viewKey}
              type="button"
              aria-pressed={viewMode === viewKey}
              onClick={() => setViewMode(viewKey)}
              className={`relative inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 max-sm:min-h-[44px] cursor-pointer transition-colors ${
                viewMode === viewKey ? 'text-[var(--dr-aqua)]' : 'text-[#94B8B2] hover:text-white'
              }`}
            >
              {viewMode === viewKey && (
                <m.span layoutId="timeline-view-pill" transition={SPRING_SNAPPY} className="absolute inset-0 rounded-full glass-pill-active" />
              )}
              <Icon className="relative w-3.5 h-3.5 shrink-0" />
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>
        )}
        <div className="flex items-center gap-2">
          {mode === 'list' && !listOnly && (
            <button
              type="button"
              aria-pressed={showBackgroundEvents}
              onClick={handleToggleShowBackground}
              className={`glass-pill inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium cursor-pointer ${
                showBackgroundEvents ? 'text-[var(--dr-aqua)]' : ''
              }`}
            >
              <span>{language === 'ar' ? 'مواعيد النظام' : 'System items'}</span>
            </button>
          )}
          {model.unplacedBlocks.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs font-semibold text-amber-300">
              <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              <span>تحتاج توظيف</span>
              <span className="font-mono-tabular">· {model.unplacedBlocks.length}</span>
            </span>
          )}
        </div>
      </div>

      <UnplacedTray
        unplacedBlocks={model.unplacedBlocks} placeableCount={placeableItems.length}
        language={language} todayIso={todayIso} isSyncingAutoPlace={isSyncingAutoPlace}
        onOpenAutoPlaceSheet={() => setConfirmSheetOpen(true)}
        onAutoPlaceItem={handleAutoPlaceOne} onEditItem={handleEditUnplaced}
        onCancelItem={handleCancelUnplaced} onPostponeItem={handlePostponeUnplacedItem}
      />

      {mode === 'grid' ? (
        <TimeGrid
          model={model} language={language} nowMinutes={nowMinutes}
          showBackgroundEvents={showBackgroundEvents}
          onToggleBackgroundEvents={handleToggleShowBackground}
          onSelectFreeGap={onSelectFreeGap}
          onSelectActiveItem={setEditingItem}
          onCommitDragOrResize={(item, next) => {
            const startMin = snapTo5(next.startMin);
            const durationMin = Math.max(5, Math.round(next.durationMin / 5) * 5);
            if (item.kind === 'habit' && item.habit && onCommitHabitMove) {
              const suggestedAnchor = mapMinutesToHabitAnchor(startMin, prayers, plan);
              const prevAnchor = item.habit.dailyOverrides?.[todayIso]?.anchor ?? item.habit.anchor;
              showHabitToast({
                id: Date.now(),
                habit: item.habit,
                emoji: item.emoji,
                prevStartMin: item.startMin,
                prevDurationMin: item.durationMin,
                prevAnchor,
                nextStartMin: startMin,
                nextDurationMin: durationMin,
                suggestedAnchor,
              });
            }
            return handleCommitBlockChange(item, { startMin, durationMin, scope: 'today' });
          }}
        />
      ) : (
        <TimelineNodes
          nodes={listNodes} language={language} nowMinutes={nowMinutes}
          onToggleMovable={handleToggleMovable}
          onRestoreItem={onRestoreItem}
          onDeleteItem={onDeleteEventBlock}
          onEditItem={setEditingItem}
        />
      )}

      <TimelineSheets
        language={language} pendingMove={pendingMove} isApplyingMove={isApplyingMove}
        onClosePendingMove={() => setPendingMove(null)} onCommitPendingMove={handleCommitPendingMove}
        confirmSheetOpen={confirmSheetOpen} isSyncingAutoPlace={isSyncingAutoPlace}
        placeableItems={placeableItems} onCloseAutoPlace={() => setConfirmSheetOpen(false)}
        onApplyAutoPlace={handleApplyAutoPlace}
        habitToast={habitToast}
        onUndoHabitDrag={() => {
          if (!habitToast || !onCommitHabitMove) return;
          void onCommitHabitMove(habitToast.habit, 'today', {
            startMin: habitToast.prevStartMin,
            durationMin: habitToast.prevDurationMin,
            suggestedAnchor: habitToast.prevAnchor,
          });
          clearHabitToast();
        }}
        onPinHabitDrag={() => {
          if (!habitToast || !onCommitHabitMove) return;
          void onCommitHabitMove(habitToast.habit, 'permanent', {
            startMin: habitToast.nextStartMin,
            durationMin: habitToast.nextDurationMin,
            suggestedAnchor: habitToast.suggestedAnchor,
          });
          clearHabitToast();
        }}
      />
      <BlockEditorSheet
        item={editingItem} model={model} prayers={prayers} plan={plan} profile={profile}
        todayIso={todayIso} language={language} isSaving={isApplyingMove}
        onClose={() => setEditingItem(null)} onToggleComplete={handleToggleMovable}
        onSave={async (item, next) => {
          setIsApplyingMove(true);
          try { await handleCommitBlockChange(item, next); setEditingItem(null); } finally { setIsApplyingMove(false); }
        }}
      />
    </div>
    </MotionMaxScope>
  );
};
