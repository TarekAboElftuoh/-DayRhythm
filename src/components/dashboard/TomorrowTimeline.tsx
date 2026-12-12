import { exactSlot, type DragMode } from '../../engines/rhythm/resizeClamp';
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { LayoutGrid, List } from 'lucide-react';
import { formatMinutes24h } from '../../engines/prayerEngine';
import { mapMinutesToHabitAnchor, nextDayTaskCompleted, type DayTimelinePlacedItem, type DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import { BlockEditorSheet } from '../timeline/BlockEditorSheet';
import { isBlockingAnchor } from '../../engines/rhythm/timelineTypes';
import { eventOverlapSnapshot, subscribeEventOverlap } from '../../engines/rhythm/eventOverlapPrefs';
import { buildTomorrowTimeline } from '../../engines/rhythm/tomorrowTimeline';
import { buildVisibleTomorrowModel, resolveProfileLocationOn } from '../../engines/rhythm/occupiedSchedule';
import { isTravelActiveOn } from '../../engines/schedule/travelPause';
import { loadSpecialFastDecisions, SPECIAL_FAST_DECISION_EVENT } from '../../utils/specialFastDecisions';
import { TimeGrid } from '../timeline/TimeGrid';
import { withSystemTasks } from '../timeline/gridVisibility';
import { useShowSystemEvents, useTimelineViewMode } from '../timeline/useTimelineViewMode';
import { TimelineNodes } from '../timeline/TimelineNodes';
import { UnplacedTray } from '../timeline/UnplacedTray';
import { UnplacedDragGhost } from '../timeline/UnplacedDragGhost';
import { useUnplacedTrayLayer } from '../timeline/useUnplacedTrayLayer';
import { useRegisterGridDragStart } from '../timeline/GridDragBridge';
import { FreeGapActionSheet } from '../timeline/FreeGapActionSheet';
import { HabitDragToast } from '../timeline/HabitDragToast';
import { useHabitDragToast } from '../timeline/useHabitDragToast';
import { isBackgroundTimelineItem, type TimelineRenderNode } from '../timeline/types';
import type { DashboardController } from './useDashboardController';
import { useFreeGapPicker } from './useFreeGapPicker';

/** غداً: the full grid / list for tomorrow. Moves, resizes and edits are written to tomorrow's date only. */
export const TomorrowTimeline: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, activeTimeZone, travelState, lifeProfile, habits, medications, calendarEvents, isSyncingAutoPlace, onDeleteDayTask,
    calendarConnected, dayTasks, sunlightSettings, tomorrowCairoIso, formatCairoDayHeading, onOpenAssistantWithPrompt,
    autoPlacedBlockStarts, autoPlacedBlockDurations, localEventDetails, unplacedLocalBlockIds, tomorrowMoves, onToggleHabitLockMerge,
  } = d;
  const [editingItem, setEditingItem] = useState<DayTimelinePlacedItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [viewMode, setViewMode] = useTimelineViewMode();
  const [showSystem, setShowSystem] = useShowSystemEvents();
  const [decisions, setDecisions] = useState(loadSpecialFastDecisions);
  const { habitToast, showHabitToast, clearHabitToast } = useHabitDragToast();
  useEffect(() => {
    const sync = () => setDecisions(loadSpecialFastDecisions());
    window.addEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
    return () => window.removeEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
  }, []);

  const eventOverlap = useSyncExternalStore(subscribeEventOverlap, eventOverlapSnapshot);
  const { fullModel, model: rawModel, prayers, plan } = useMemo(() => {
    const location = resolveProfileLocationOn(travelState, lifeProfile, tomorrowCairoIso);
    const built = buildTomorrowTimeline({
      tomorrowIso: tomorrowCairoIso, location, timeZone: activeTimeZone, profile: lifeProfile, habits, medications,
      calendarEvents, dayTasks: dayTasks.tasks, rolloverMode: dayTasks.rolloverMode, specialFastDecisions: decisions, sunSettings: sunlightSettings, travelState,
      localMoves: { starts: autoPlacedBlockStarts, durations: autoPlacedBlockDurations, details: localEventDetails, unplaced: unplacedLocalBlockIds },
    });
    // Finished items leave tomorrow's visual grid/list, while fullModel keeps them occupied for the editor.
    return { ...built, fullModel: built.model, model: buildVisibleTomorrowModel(built.model) };
  }, [eventOverlap, tomorrowCairoIso, travelState, activeTimeZone, lifeProfile, habits, medications, calendarEvents, dayTasks.tasks, dayTasks.rolloverMode, decisions, sunlightSettings, autoPlacedBlockStarts, autoPlacedBlockDurations, localEventDetails, unplacedLocalBlockIds]);

  const offerHabitEveryDay = (
    item: DayTimelinePlacedItem,
    slot: { startMin: number; durationMin: number; mode?: DragMode }
  ) => {
    if (item.kind !== 'habit' || !item.habit) return;
    const prevAnchor = item.habit.dailyOverrides?.[tomorrowCairoIso]?.anchor ?? item.habit.anchor;
    showHabitToast({
      id: Date.now(),
      habit: item.habit,
      emoji: item.emoji,
      prevStartMin: item.startMin,
      prevDurationMin: item.durationMin,
      prevAnchor,
      nextStartMin: slot.startMin,
      nextDurationMin: slot.durationMin,
      mode: slot.mode,
      suggestedAnchor: mapMinutesToHabitAnchor(slot.startMin, prayers, plan),
    });
  };

  // Same exact minutes and routing as today's DayTimelineView, against tomorrow's prayers and plan.
  const commit = async (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number; mode?: DragMode; scope: 'today' | 'permanent' }) => {
    const { startMin, durationMin, mode } = exactSlot(item, next);
    if (item.kind === 'habit' && item.habit) {
      await tomorrowMoves.handleCommitHabitMove(item.habit, next.scope, { startMin, durationMin, mode, suggestedAnchor: mapMinutesToHabitAnchor(startMin, prayers, plan) });
    } else if (item.kind === 'task' || item.kind === 'event') {
      await tomorrowMoves.handleCommitTimelineItemMove(
        { kind: item.kind, title: item.title, durationMin, scheduleBlock: item.scheduleBlock, dayTaskId: item.dayTaskId },
        { startMin, time24: formatMinutes24h(startMin) }
      );
    }
  };

  const confirmDeleteEvent = (item: DayTimelinePlacedItem) => {
    const ev = calendarEvents.find((e) => e.id === item.googleEventId);
    if (ev) d.setConfirmDeleteGoogleEv(ev);
  };
  // "إلغاء" on tomorrow's tray: a DayTask is marked done, a habit skips tomorrow, an event asks to delete.
  const cancelUnplaced = (placed: DayTimelinePlacedItem, item: DayTimelineUnplacedItem) => {
    if (item.dayTaskId) {
      const next = nextDayTaskCompleted(dayTasks.tasks, item.dayTaskId);
      if (next !== null) dayTasks.patch(item.dayTaskId, { completed: next });
    } else if (item.kind === 'habit') void tomorrowMoves.handlePostponeUnplaced(item, tomorrowCairoIso);
    else if (calendarConnected) confirmDeleteEvent(placed);
  };
  const { gridHandleRef, externalDrag, trayProps, startExternalDrag } = useUnplacedTrayLayer({
    model: rawModel, language, dateIso: tomorrowCairoIso, captureTodayIso: d.todayCairoIso, nowMinutes: rawModel.wakeMin, isSyncingAutoPlace, gridMode: viewMode === 'grid',
    commit: (item, next) => {
      offerHabitEveryDay(item, next);
      return commit(item, next);
    },
    onConfirmAutoPlace: tomorrowMoves.handleConfirmAutoPlace,
    onPostponeUnplaced: tomorrowMoves.handlePostponeUnplaced, onEditItem: setEditingItem, onCancelItem: cancelUnplaced,
  });

  // Mounted only while غداً is selected, so today's and tomorrow's grids never register together.
  useRegisterGridDragStart(startExternalDrag);
  const picker = useFreeGapPicker(null);

  const viewModel = useMemo(() => withSystemTasks(rawModel, showSystem), [rawModel, showSystem]);

  const nodes = useMemo<TimelineRenderNode[]>(() => [
    ...viewModel.lockedBlocks.filter((b) => showSystem || isBlockingAnchor(b)).map((b) => ({ kind: 'locked' as const, sortMin: (b.startMin - viewModel.wakeMin + 1440) % 1440, data: b })),
    ...viewModel.placedBlocks.filter((p) => showSystem || !isBackgroundTimelineItem(p)).map((p) => ({ kind: 'placed' as const, sortMin: (p.startMin - viewModel.wakeMin + 1440) % 1440, data: p })),
  ].sort((a, b) => a.sortMin - b.sortMin), [viewModel, showSystem]);

  const calendarPaused = isTravelActiveOn(travelState, tomorrowCairoIso) && travelState.deferredCategories?.includes('calendar');
  const allDayEvents = calendarPaused ? [] : d.tomorrowEvents.filter((ev) => ev.isAllDay);
  const toggleSystem = () => setShowSystem((prev) => !prev);
  const pill = (active: boolean) =>
    `inline-flex items-center gap-1 sm:gap-1.5 rounded-full px-2 sm:px-2.5 py-1 max-sm:min-h-[40px] cursor-pointer transition-colors ${active ? 'glass-pill-active text-[var(--dr-aqua)]' : 'text-[#94B8B2] hover:text-white'}`;

  return (
    <div className="mt-3.5 space-y-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-zinc-200">{formatCairoDayHeading(tomorrowCairoIso)}</div>
        <button
          type="button"
          onClick={() => onOpenAssistantWithPrompt(`راجع مواعيد الغد (${tomorrowCairoIso}) من تقويمي وساعدني في التجهيز المسبق وترتيب الأولويات بهدوء.`)}
          className="text-xs text-[var(--dr-aqua)] font-semibold hover:underline cursor-pointer whitespace-nowrap"
        >
          جهّز الغد مع Gemini ←
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 rounded-xl border glass-card px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs">
        <div role="group" className="glass-pill inline-flex items-center p-0.5 font-semibold shrink-0">
          <button type="button" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')} className={`${pill(viewMode === 'list')} whitespace-nowrap`}>
            <List className="w-3.5 h-3.5 shrink-0" /><span>{language === 'ar' ? 'عرض القائمة' : 'List'}</span>
          </button>
          <button type="button" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')} className={`${pill(viewMode === 'grid')} whitespace-nowrap`}>
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" /><span>{language === 'ar' ? 'الشبكة' : 'Grid'}</span>
          </button>
        </div>
        <button type="button" aria-pressed={showSystem} onClick={toggleSystem} className={`glass-pill inline-flex items-center px-2.5 sm:px-3 py-1 max-sm:min-h-[44px] whitespace-nowrap font-medium cursor-pointer ${showSystem ? 'text-[var(--dr-aqua)]' : ''}`}>
          {language === 'ar' ? 'مواعيد النظام' : 'System items'}
        </button>
      </div>

      {allDayEvents.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {allDayEvents.map((ev) => (
            <span key={`${ev.calendarId ?? 'primary'}-${ev.id}`} className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-zinc-200">
              {d.resolveCalendarEventText(ev).title} · طوال اليوم
            </span>
          ))}
        </div>
      )}

      <UnplacedTray {...trayProps} />

      {viewMode === 'grid' ? (
        <TimeGrid
          futureDay model={viewModel} language={language} nowMinutes={0}
          onSelectActiveItem={setEditingItem}
          onCommitDragOrResize={(item, next) => {
            const slot = exactSlot(item, next);
            offerHabitEveryDay(item, slot);
            return commit(item, { ...slot, scope: 'today' });
          }}
          showBackgroundEvents={showSystem} onToggleBackgroundEvents={toggleSystem}
          externalDrag={externalDrag} gridHandleRef={gridHandleRef}
          onSelectFreeGap={picker.openGap}
        />
      ) : (
        <TimelineNodes nodes={nodes} language={language} nowMinutes={-1} onEditItem={setEditingItem} />
      )}

      <BlockEditorSheet
        item={editingItem} model={rawModel} occupiedPlacedBlocks={fullModel.placedBlocks} prayers={prayers} plan={plan} profile={lifeProfile} todayIso={tomorrowCairoIso} language={language}
        futureDay isSaving={isSaving} onClose={() => setEditingItem(null)} onToggleHabitLockMerge={onToggleHabitLockMerge}
        onDeleteEvent={calendarConnected ? confirmDeleteEvent : undefined}
        onMoveToUnplaced={tomorrowMoves.handleMoveTimelineItemToUnplaced} onDeleteDayTask={onDeleteDayTask}
        calendarConnected={calendarConnected} onUpdateEventDetails={tomorrowMoves.handleUpdateEventDetails}
        onSave={async (item, next) => { setIsSaving(true); try { await commit(item, next); setEditingItem(null); } finally { setIsSaving(false); } }}
      />
      <HabitDragToast
        language={language}
        habitToast={habitToast}
        pinLabel="كل يوم"
        onUndoHabitDrag={() => {
          if (!habitToast) return;
          void tomorrowMoves.handleCommitHabitMove(habitToast.habit, 'today', {
            startMin: habitToast.prevStartMin, durationMin: habitToast.prevDurationMin,
            suggestedAnchor: habitToast.prevAnchor, mode: 'resize',
          });
          clearHabitToast();
        }}
        onPinHabitDrag={() => {
          if (!habitToast) return;
          void tomorrowMoves.handleCommitHabitMove(habitToast.habit, 'permanent', {
            startMin: habitToast.nextStartMin, durationMin: habitToast.nextDurationMin,
            suggestedAnchor: habitToast.suggestedAnchor, mode: habitToast.mode,
          });
          clearHabitToast();
        }}
      />
      <UnplacedDragGhost drag={externalDrag} />
      <FreeGapActionSheet d={d} dateIso={tomorrowCairoIso} slot={picker.slot} onClose={picker.closeGap} />
    </div>
  );
};
