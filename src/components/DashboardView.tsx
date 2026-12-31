import { isWaterPaused } from './dashboard/hydration/cupState';
import React, { Suspense, lazy, useEffect, useMemo } from 'react';
import { HABIT_EDIT_EVENT } from '../engines/rhythm/habitOverlap';
import { useDashboardController } from './dashboard/useDashboardController';
import type { DashboardViewProps } from './dashboard/types';
import { ContextBar } from './dashboard/ContextBar';
import { DashboardRituals } from './rituals/DashboardRituals';
import { DashboardStatusStrip } from './dashboard/DashboardStatusStrip';
import { PriorityAlertsStrip } from './dashboard/PriorityAlertsStrip';
import { LowStockAlertBanner } from './dashboard/LowStockAlertBanner';
import { FocalHeroCard } from './dashboard/FocalHeroCard';
import { ScheduleAndTasksCard } from './dashboard/ScheduleAndTasksCard';
import { useExitLinger } from '../hooks/useExitLinger';
import { preloadable } from './ui/preloadable';
import { runWhenIdle } from './ui/useDeferredSheet';
import { useScheduleSplit } from './dashboard/useScheduleSplit';
import { HabitsSection } from './dashboard/HabitsSection';
import { CreativeAndGmailSection } from './dashboard/CreativeAndGmailSection';
import { HydrationCard } from './dashboard/HydrationCard';
import { MedicationsCard } from './dashboard/MedicationsCard';
const importCreateEvent = () => import('./dashboard/CreateEventModal').then((m) => ({ default: m.CreateEventModal }));
const importHabitForm = () => import('./dashboard/HabitFormModal').then((m) => ({ default: m.HabitFormModal }));
const { Component: CreateEventModal, preload: preloadCreateEvent } = preloadable(importCreateEvent);
const { Component: HabitFormModal, preload: preloadHabitForm } = preloadable(importHabitForm);
const ConfirmActionModals = lazy(() => import('./dashboard/ConfirmActionModals').then((m) => ({ default: m.ConfirmActionModals })));
const DeleteMedModal = lazy(() => import('./dashboard/DeleteMedModal').then((m) => ({ default: m.DeleteMedModal })));

export const DashboardView: React.FC<DashboardViewProps> = (props) => {
  const d = useDashboardController(props);
  const split = useScheduleSplit();
  const { habitList, openEditHabitModal } = d;
  // A sheet that opens from another one must be ready, or the page lights up between the two.
  useEffect(() => runWhenIdle(() => {
    for (const load of [preloadCreateEvent, preloadHabitForm]) void load().catch(() => undefined);
  }), []);
  useEffect(() => {
    const onEdit = (ev: Event) => {
      const habit = habitList.find((h) => h.id === (ev as CustomEvent<{ habitId?: string }>).detail?.habitId);
      if (habit) openEditHabitModal(habit);
    };
    window.addEventListener(HABIT_EDIT_EVENT, onEdit);
    return () => window.removeEventListener(HABIT_EDIT_EVENT, onEdit);
  }, [habitList, openEditHabitModal]);
  // The card shows the bonus the plan actually applied (fasting days get less).
  const { weatherInfo } = d;
  const { heatBonusMl } = d.dailyRhythmPlan;
  const cardWeather = useMemo(() => weatherInfo && { ...weatherInfo, heatBonusMl }, [weatherInfo, heatBonusMl]);
  const hasConfirmModal = Boolean(
    d.confirmHeroCompleteId ||
    d.confirmDeleteGoogleEv ||
    d.pendingGmailEventConfirm ||
    d.pendingCreativeCalendarConfirm?.suggestedSlot
  );

  // Sheets stay mounted through their exit; their own reset effects run on close too.
  const newEventMounted = useExitLinger(d.newEventModalOpen);
  const confirmMounted = useExitLinger(hasConfirmModal);
  const deleteMedMounted = useExitLinger(Boolean(d.pendingDeleteMed));
  const habitMounted = useExitLinger(d.habitModalOpen);

  return (
    <div className="mx-auto max-w-[1380px] px-[28px] md:px-5 py-4 sm:py-5 space-y-3 sm:space-y-5 overflow-x-clip text-sm md:text-base">
      <ContextBar d={d} />
      <DashboardStatusStrip d={d} />
      <PriorityAlertsStrip d={d} />
      <FocalHeroCard
        language={d.language}
        prayers={d.prayers}
        pomodoro={d.pomodoro}
        onOpenPomodoro={d.onOpenPomodoro}
        calendarConnected={d.calendarConnected}
        prayersReady={d.prayersReady}
        locationResolutionState={d.locationResolutionState}
        activeTimeZone={d.activeTimeZone}
        setConfirmHeroCompleteId={d.setConfirmHeroCompleteId}
        nowMinutes={d.nowMinutes}
        nextAlarmBlock={d.nextAlarmBlock}
        nextObligatoryPrayerId={d.nextObligatoryPrayerId}
        isNextBlockHappeningNow={d.isNextBlockHappeningNow}
        nextAlarmDisplay={d.nextAlarmDisplay}
        guestNextPrayer={d.guestNextPrayer}
        heroProgressPct={d.heroProgressPct}
      />
      {/* Above the hero: only what needs an answer now. Planning notices wait below it. */}
      <LowStockAlertBanner d={d} />
      <DashboardRituals d={d} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 items-start">
        {/* Phones flatten both columns (contents) so the order-* classes interleave the cards. */}
        <div className={split.isSplit ? 'contents lg:block lg:col-span-12 lg:space-y-5' : 'contents lg:block lg:col-span-7 lg:space-y-5'}>
          <div className="order-1 lg:order-none min-w-0 empty:hidden">
            <ScheduleAndTasksCard d={d} split={split} />
          </div>
          <div className="order-5 lg:order-none min-w-0 empty:hidden">
            <CreativeAndGmailSection d={d} />
          </div>
        </div>
        <div className={split.isSplit ? 'contents lg:grid lg:col-span-12 lg:grid-cols-2 xl:grid-cols-3 lg:items-start lg:gap-5' : 'contents lg:block lg:col-span-5 lg:space-y-5'}>
          <div className="order-2 lg:order-none min-w-0 empty:hidden">
            <HabitsSection
              todayIso={d.todayCairoIso}
              language={d.language}
              habits={d.habits}
              resolvedHabits={d.resolvedHabits}
              canAddHabit={Boolean(d.onAddHabit)}
              canUpdateHabit={Boolean(d.onUpdateHabit)}
              canToggleHabitStatus={Boolean(d.onToggleHabitStatus)}
              onToggleHabitToday={d.onToggleHabitToday}
              onToggleHabitStatus={d.onToggleHabitStatus}
              cardSurface={d.cardSurface}
              wakeMin={d.dailyRhythmPlan.dayStartMin}
              nowMinutes={d.nowMinutes}
              showPlannedHabits={d.showPlannedHabits}
              setShowPlannedHabits={d.setShowPlannedHabits}
              onOpenNewHabitModal={d.openNewHabitModal}
              onOpenEditHabitModal={d.openEditHabitModal}
            />
          </div>
          <div className="order-3 lg:order-none min-w-0 empty:hidden">
            <HydrationCard
              language={d.language}
              hydrationToday={d.hydrationToday}
              hydrationHistory={d.hydrationHistory}
              onToggleWaterSlot={d.onToggleWaterSlot}
              isFastingToday={Boolean(d.dailyRhythmPlan.isFastingToday)}
              weatherInfo={cardWeather}
              capDeficitMl={(d.dailyRhythmPlan.hydrationCapDeficitCups ?? 0) * d.dailyRhythmPlan.cupSizeMl}
              cardSurface={d.cardSurface}
              scheduledHydrationSlots={d.scheduledHydrationSlots}
              scheduledTargetCups={d.scheduledTargetCups}
              displayedCupsLogged={d.displayedCupsLogged}
              totalMl={d.totalMl}
              targetMl={d.targetMl}
              waterPct={d.waterPct}
              nextCup={d.nextCup}
              nowMinutes={d.nowMinutes}
              lowEnergyActive={d.lowEnergyActive}
              waterPaused={isWaterPaused(d.travelState)}
            />
          </div>
          <div className="order-4 lg:order-none min-w-0 empty:hidden">
            <MedicationsCard d={d} />
          </div>
        </div>
      </div>

      {newEventMounted && <Suspense fallback={null}><CreateEventModal d={d} /></Suspense>}
      {confirmMounted && <Suspense fallback={null}><ConfirmActionModals d={d} /></Suspense>}
      {deleteMedMounted && <Suspense fallback={null}><DeleteMedModal d={d} /></Suspense>}
      {habitMounted && <Suspense fallback={null}><HabitFormModal d={d} /></Suspense>}
    </div>
  );
};
