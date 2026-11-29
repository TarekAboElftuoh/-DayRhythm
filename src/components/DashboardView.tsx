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
import { SleepAndWeeklyReportCard } from './dashboard/SleepAndWeeklyReportCard';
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
    <div className="mx-auto max-w-[1380px] px-3 sm:px-5 py-3 sm:py-5 space-y-4 md:space-y-6 overflow-x-hidden text-sm md:text-[15px]">
      <ContextBar d={d} actions={isDesktop ? <QuickModesStrip d={d} compact /> : undefined} />
      {!isDesktop && <QuickModesStrip d={d} />}
      <PriorityAlertsStrip d={d} />
      <LowStockAlertBanner d={d} />
      <FocalHeroCard d={d} />

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
        <div className="md:col-span-7 space-y-3">
          <ScheduleAndTasksCard d={d} />
          <HabitsSection d={d} />
          <CreativeAndGmailSection d={d} />
        </div>
        <div className="md:col-span-5 space-y-3">
          <HydrationCard d={d} />
          <MedicationsCard d={d} />
          <SleepAndWeeklyReportCard d={d} />
        </div>
      </div>

      <Suspense fallback={null}><CreateEventModal d={d} /></Suspense>
      <Suspense fallback={null}><ConfirmActionModals d={d} /></Suspense>
      <Suspense fallback={null}><DeleteMedModal d={d} /></Suspense>
      <Suspense fallback={null}><HabitFormModal d={d} /></Suspense>
    </div>
  );
};
