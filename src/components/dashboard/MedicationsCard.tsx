import React, { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { Plus, ChevronDown, ChevronUp, BarChart3, Pill } from 'lucide-react';
import { buildMedDayContext } from '../../engines/rhythm/medDayContext';
import { subscribeWidgetDeepLink } from '../../services/widgetDeepLinkBus';
import { ErrorBoundary } from '../ErrorBoundary';
import { GlassButton } from '../ui/GlassButton';
import { EmptyState } from '../ui/EmptyState';
import { AdherenceRing } from '../medications/card/AdherenceRing';
import { NextDoseStrip } from '../medications/card/NextDoseStrip';
import { ChartLoadingFallback } from './DashboardShared';
import { MedEditorSheet } from './MedEditorSheet';
import { MedicationItemCard } from './MedicationItemCard';
import { buildNextDoseModels } from './medCardModel';
import type { DashboardController } from './useDashboardController';
const MedicationConsumptionChart = lazy(() => import('../MedicationConsumptionChart').then((m) => ({ default: m.MedicationConsumptionChart })));

export const MedicationsCard: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    medications, todayCairoIso, cardSurface, showMedChart, setShowMedChart, medAdherenceSummary, medEditor,
    openAddMed, openEditMed, closeMedEditor, last7CairoDays, nowMinutes, travelState,
    prayers, dailyRhythmPlan, lifeProfile, activeBlocks, medFajrMin, medMaghribMin,
    onToggleMedication, setPendingDeleteMed, setDeleteMedStep, setDeleteMedConfirmed,
  } = d;

  const medDay = useMemo(
    () => buildMedDayContext({ dateIso: todayCairoIso, prayers, plan: dailyRhythmPlan, profile: lifeProfile }),
    [todayCairoIso, prayers, dailyRhythmPlan, lifeProfile]
  );
  const nextDoses = useMemo(
    () => buildNextDoseModels(medications, medDay, nowMinutes, travelState),
    [medications, medDay, nowMinutes, travelState]
  );
  const fallbackCtx = useMemo(
    () => ({ isFastingToday: Boolean(dailyRhythmPlan.isFastingToday), fajrMin: medFajrMin, maghribMin: medMaghribMin }),
    [dailyRhythmPlan.isFastingToday, medFajrMin, medMaghribMin]
  );

  const takeNext = (id: string) => {
    const dose = nextDoses.find((n) => n.id === id);
    if (dose) onToggleMedication(dose.medId, dose.doseTime24);
  };
  const requestDelete = (med: (typeof medications)[number]) => {
    setPendingDeleteMed(med);
    setDeleteMedStep(1);
    setDeleteMedConfirmed(false);
  };

  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => subscribeWidgetDeepLink((link) => {
    if (link.kind !== 'next_dose') return false;
    sectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    return true;
  }), []);

  return (
    <MotionMaxScope>
      <ErrorBoundary sectionTitle="العلاجات والمكملات" compact>
        <section ref={sectionRef} className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
            <div className="flex items-center gap-2 min-w-0">
              <Pill strokeWidth={1.5} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--text-primary)] truncate">العلاجات والمكملات</h2>
              {medications.length > 0 && (
                <AdherenceRing
                  taken={medAdherenceSummary.todayTakenDoses}
                  due={medAdherenceSummary.todayDueDoses}
                  className="shrink-0"
                />
              )}
            </div>
            {medications.length > 0 && (
              <GlassButton size="sm" onClick={openAddMed} aria-haspopup="dialog" className="min-h-11 shrink-0 text-[var(--dr-aqua)]">
                <Plus strokeWidth={2} className="w-4 h-4" aria-hidden="true" />
                <span>إضافة</span>
              </GlassButton>
            )}
          </div>

          {medications.length === 0 ? (
            <EmptyState
              icon={Pill}
              title="لا توجد علاجات أو مكملات."
              actionLabel="أضف أول علاج"
              onAction={openAddMed}
            />
          ) : (
            <>
              <NextDoseStrip doses={nextDoses} onTake={takeNext} />
              <MedicationItemCard
                medications={medications}
                days={last7CairoDays}
                fallbackCtx={fallbackCtx}
                nowMin={nowMinutes}
                timeZone={d.activeTimeZone}
                travelState={travelState}
                onToggleMedication={onToggleMedication}
                onToggleMedicationDate={d.onToggleMedicationDate}
                onEditMedication={openEditMed}
                onRequestDelete={requestDelete}
              />
            </>
          )}

          {medications.length > 0 && (
            <div className="pt-2 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
              <button
                type="button"
                onClick={() => setShowMedChart((v) => !v)}
                aria-expanded={showMedChart}
                className="min-h-[44px] py-1 text-xs text-zinc-400 hover:text-[var(--dr-aqua)] flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <BarChart3 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                <span>تحليل <bdi dir="ltr">14</bdi> يومًا وموعد الشراء المتوقع</span>
                {showMedChart ? <ChevronUp strokeWidth={1.75} className="w-4 h-4" /> : <ChevronDown strokeWidth={1.75} className="w-4 h-4" />}
              </button>
              {showMedChart && (
                <Suspense fallback={<ChartLoadingFallback />}>
                  <MedicationConsumptionChart medications={medications} todayCairoIso={todayCairoIso} />
                </Suspense>
              )}
            </div>
          )}
        </section>

        <MedEditorSheet
          medEditor={medEditor}
          medications={medications}
          todayIso={todayCairoIso}
          prayers={prayers}
          plan={dailyRhythmPlan}
          profile={lifeProfile}
          activeBlocks={activeBlocks}
          onAddMedication={d.onAddMedication}
          onUpdateMedication={d.onUpdateMedication}
          onOpenAssistantWithPrompt={d.onOpenAssistantWithPrompt}
          showToast={d.showToast}
          onClose={closeMedEditor}
        />
      </ErrorBoundary>
    </MotionMaxScope>
  );
};
