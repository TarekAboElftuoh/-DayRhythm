import { isWaterPaused } from './dashboard/hydration/cupState';
import React, { Suspense, lazy } from 'react';
import { useDashboardController } from './dashboard/useDashboardController';
import type { DashboardViewProps } from './dashboard/types';
import { ContextBar } from './dashboard/ContextBar';
import { DashboardRituals } from './rituals/DashboardRituals';
import { DashboardStatusStrip } from './dashboard/DashboardStatusStrip';
import { PriorityAlertsStrip } from './dashboard/PriorityAlertsStrip';
import { LowStockAlertBanner } from './dashboard/LowStockAlertBanner';
import { FocalHeroCard } from './dashboard/FocalHeroCard';
import { SunlightCard } from './SunlightCard';
import { ScheduleAndTasksCard } from './dashboard/ScheduleAndTasksCard';
import { useScheduleSplit } from './dashboard/useScheduleSplit';
import { HabitsSection } from './dashboard/HabitsSection';
import { CreativeAndGmailSection } from './dashboard/CreativeAndGmailSection';
import { HydrationCard } from './dashboard/HydrationCard';
import { MedicationsCard } from './dashboard/MedicationsCard';
import { UndoHost } from './ui/UndoPill';
const CreateEventModal = lazy(() => import('./dashboard/CreateEventModal').then((m) => ({ default: m.CreateEventModal })));
const ConfirmActionModals = lazy(() => import('./dashboard/ConfirmActionModals').then((m) => ({ default: m.ConfirmActionModals })));
const DeleteMedModal = lazy(() => import('./dashboard/DeleteMedModal').then((m) => ({ default: m.DeleteMedModal })));
const HabitFormModal = lazy(() => import('./dashboard/HabitFormModal').then((m) => ({ default: m.HabitFormModal })));

export const DashboardView: React.FC<DashboardViewProps> = (props) => {
  const d = useDashboardController(props);
  const split = useScheduleSplit();
  // Heat warnings can live in the charging card. Keep the inbox trigger next to its open panel.
  const priorityContext = d.phoneBattery?.thermalGuard || (d.phoneBattery?.temperatureC ?? 0) > 41
    || d.showSilentInbox || d.silentNotifications.length > 0;
  const lowStock = d.lowStockMedications.length > 0;

  return (
    <div className="mx-auto max-w-[1380px] px-7 sm:px-5 py-3 sm:py-4 space-y-3 sm:space-y-4 overflow-x-clip text-sm md:text-base">
      {priorityContext && <ContextBar d={d} />}
      <PriorityAlertsStrip d={d} />
      <DashboardStatusStrip d={d} />
      {lowStock && <LowStockAlertBanner d={d} />}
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
        upNextSecond={d.upNextSecond}
        nextObligatoryPrayerId={d.nextObligatoryPrayerId}
        isNextBlockHappeningNow={d.isNextBlockHappeningNow}
        nextAlarmDisplay={d.nextAlarmDisplay}
        guestNextPrayer={d.guestNextPrayer}
        heroProgressPct={d.heroProgressPct}
      />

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
          <div className="order-2 lg:order-none min-w-0 empty:hidden space-y-3 lg:[&>header]:flex-col lg:[&>header]:items-stretch lg:[&>header>div]:flex-wrap">
            {!priorityContext && <ContextBar d={d} />}
            {!lowStock && <LowStockAlertBanner d={d} />}
            <DashboardRituals d={d} />
            {d.sunlightEnabled && d.sunlightSessions && (
              <SunlightCard sessions={d.sunlightSessions} enabled activeTimeZone={d.activeTimeZone} cardSurface={d.cardSurface} />
            )}
          </div>
          <div className="order-2 lg:order-none min-w-0 empty:hidden">
            <HabitsSection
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
              // The card shows the bonus the plan actually applied (fasting days get less).
              weatherInfo={d.weatherInfo && { ...d.weatherInfo, heatBonusMl: d.dailyRhythmPlan.heatBonusMl }}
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

      <UndoHost />
      <Suspense fallback={null}><CreateEventModal d={d} /></Suspense>
      <Suspense fallback={null}><ConfirmActionModals d={d} /></Suspense>
      <Suspense fallback={null}><DeleteMedModal d={d} /></Suspense>
      <Suspense fallback={null}><HabitFormModal d={d} /></Suspense>
    </div>
  );
};
