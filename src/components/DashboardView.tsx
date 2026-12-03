import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useDashboardController } from './dashboard/useDashboardController';
import type { DashboardViewProps } from './dashboard/types';
import { ContextBar } from './dashboard/ContextBar';
import { QuickModesStrip } from './dashboard/QuickModesStrip';
import { PriorityAlertsStrip } from './dashboard/PriorityAlertsStrip';
import { LowStockAlertBanner } from './dashboard/LowStockAlertBanner';
import { FocalHeroCard } from './dashboard/FocalHeroCard';
import { ScheduleAndTasksCard } from './dashboard/ScheduleAndTasksCard';
import { HabitsSection } from './dashboard/HabitsSection';
import { CreativeAndGmailSection } from './dashboard/CreativeAndGmailSection';
import { HydrationCard } from './dashboard/HydrationCard';
import { MedicationsCard } from './dashboard/MedicationsCard';
const CreateEventModal = lazy(() => import('./dashboard/CreateEventModal').then((m) => ({ default: m.CreateEventModal })));
const ConfirmActionModals = lazy(() => import('./dashboard/ConfirmActionModals').then((m) => ({ default: m.ConfirmActionModals })));
const DeleteMedModal = lazy(() => import('./dashboard/DeleteMedModal').then((m) => ({ default: m.DeleteMedModal })));
const HabitFormModal = lazy(() => import('./dashboard/HabitFormModal').then((m) => ({ default: m.HabitFormModal })));

function useIsDesktopLayout(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches,
  );
  useEffect(() => {
    const mql = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktop(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
}

export const DashboardView: React.FC<DashboardViewProps> = (props) => {
  const d = useDashboardController(props);
  const isDesktop = useIsDesktopLayout();

  return (
    <div className="mx-auto max-w-[1380px] px-3 sm:px-5 py-3 sm:py-5 space-y-4 md:space-y-6 overflow-x-hidden text-sm md:text-base">
      <ContextBar d={d} actions={isDesktop ? <QuickModesStrip d={d} compact /> : undefined} />
      {!isDesktop && <QuickModesStrip d={d} />}
      <PriorityAlertsStrip d={d} />
      <LowStockAlertBanner d={d} />
      <FocalHeroCard
        language={d.language}
        adhanOverrideSilent={d.adhanOverrideSilent}
        onToggleAdhanOverrideSilent={d.onToggleAdhanOverrideSilent}
        onTestAdhanChime={d.onTestAdhanChime}
        prayers={d.prayers}
        pomodoro={d.pomodoro}
        onOpenPomodoro={d.onOpenPomodoro}
        calendarConnected={d.calendarConnected}
        prayersReady={d.prayersReady}
        locationResolutionState={d.locationResolutionState}
        onOpenAssistant={d.onOpenAssistant}
        activeTimeZone={d.activeTimeZone}
        sunlightSessions={d.sunlightSessions}
        sunlightEnabled={d.sunlightEnabled}
        onSnoozeSunlight={d.onSnoozeSunlight}
        onSunlightSessionEnd={d.onSunlightSessionEnd}
        cardSurface={d.cardSurface}
        setConfirmHeroCompleteId={d.setConfirmHeroCompleteId}
        nowMinutes={d.nowMinutes}
        nextAlarmBlock={d.nextAlarmBlock}
        nextObligatoryPrayerId={d.nextObligatoryPrayerId}
        isNextBlockHappeningNow={d.isNextBlockHappeningNow}
        nextAlarmDisplay={d.nextAlarmDisplay}
        guestNextPrayer={d.guestNextPrayer}
        heroProgressPct={d.heroProgressPct}
      />

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
        {/* Phones flatten both columns (contents) so the order-* classes interleave the cards. */}
        <div className="contents md:block md:col-span-7 md:space-y-3">
          <div className="order-1 md:order-none min-w-0 empty:hidden">
            <ScheduleAndTasksCard d={d} />
          </div>
          <div className="order-5 md:order-none min-w-0 empty:hidden">
            <CreativeAndGmailSection d={d} />
          </div>
        </div>
        <div className="contents md:block md:col-span-5 md:space-y-3">
          <div className="order-2 md:order-none min-w-0 empty:hidden">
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
              showPlannedHabits={d.showPlannedHabits}
              setShowPlannedHabits={d.setShowPlannedHabits}
              onOpenNewHabitModal={d.openNewHabitModal}
              onOpenEditHabitModal={d.openEditHabitModal}
            />
          </div>
          <div className="order-3 md:order-none min-w-0 empty:hidden">
            <HydrationCard
              language={d.language}
              hydrationToday={d.hydrationToday}
              hydrationHistory={d.hydrationHistory}
              onToggleWaterSlot={d.onToggleWaterSlot}
              cupSizeMl={d.lifeProfile.cupSizeMl}
              isFastingToday={Boolean(d.dailyRhythmPlan.isFastingToday)}
              hydrationSlots={d.dailyRhythmPlan.hydrationSlots}
              onTriggerTaskAlert={d.onTriggerTaskAlert}
              // The card shows the bonus the plan actually applied (fasting days get less).
              weatherInfo={d.weatherInfo && { ...d.weatherInfo, heatBonusMl: d.dailyRhythmPlan.heatBonusMl }}
              waterRemindersEnabled={d.waterRemindersEnabled}
              notificationPermission={d.notificationPermission}
              onToggleWaterReminders={d.onToggleWaterReminders}
              onRequestNotificationPermission={d.onRequestNotificationPermission}
              cardSurface={d.cardSurface}
              showHydrationSchedule={d.showHydrationSchedule}
              setShowHydrationSchedule={d.setShowHydrationSchedule}
              showWaterChart={d.showWaterChart}
              setShowWaterChart={d.setShowWaterChart}
              scheduledHydrationSlots={d.scheduledHydrationSlots}
              scheduledTargetCups={d.scheduledTargetCups}
              displayedCupsLogged={d.displayedCupsLogged}
              totalMl={d.totalMl}
              targetMl={d.targetMl}
              waterPct={d.waterPct}
              nextWaterSlot={d.nextWaterSlot}
            />
          </div>
          <div className="order-4 md:order-none min-w-0 empty:hidden">
            <MedicationsCard d={d} />
          </div>
        </div>
      </div>

      <Suspense fallback={null}><CreateEventModal d={d} /></Suspense>
      <Suspense fallback={null}><ConfirmActionModals d={d} /></Suspense>
      <Suspense fallback={null}><DeleteMedModal d={d} /></Suspense>
      <Suspense fallback={null}><HabitFormModal d={d} /></Suspense>
    </div>
  );
};
