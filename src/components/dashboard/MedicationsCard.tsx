import React, { useEffect, useMemo, useRef } from 'react';
import { Plus, Pill } from 'lucide-react';
import { buildMedDayContext } from '../../engines/rhythm/medDayContext';
import { subscribeWidgetDeepLink } from '../../services/widgetDeepLinkBus';
import { ErrorBoundary } from '../ErrorBoundary';
import { GlassButton } from '../ui/GlassButton';
import { EmptyState } from '../ui/EmptyState';
import { AdherenceRing } from '../medications/card/AdherenceRing';
import { AdherenceStrip14 } from '../medications/AdherenceStrip14';
import { MedEditorSheet } from './MedEditorSheet';
import { MedicationItemCard } from './MedicationItemCard';
import type { DashboardController } from './useDashboardController';

export const MedicationsCard: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    medications, todayCairoIso, cardSurface, medAdherenceSummary, medEditor,
    openAddMed, openEditMed, closeMedEditor, last7CairoDays, nowMinutes, travelState,
    prayers, dailyRhythmPlan, lifeProfile, activeBlocks, medFajrMin, medMaghribMin,
    onToggleMedication, setPendingDeleteMed, setDeleteMedStep, setDeleteMedConfirmed,
  } = d;

  const medDay = useMemo(
    () => buildMedDayContext({ dateIso: todayCairoIso, prayers, plan: dailyRhythmPlan, profile: lifeProfile }),
    [todayCairoIso, prayers, dailyRhythmPlan, lifeProfile]
  );
  const fallbackCtx = useMemo(
    () => ({ isFastingToday: Boolean(dailyRhythmPlan.isFastingToday), fajrMin: medFajrMin, maghribMin: medMaghribMin }),
    [dailyRhythmPlan.isFastingToday, medFajrMin, medMaghribMin]
  );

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
    <ErrorBoundary sectionTitle="العلاجات" compact>
      <section ref={sectionRef} className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
          <div className="flex items-center gap-2 min-w-0">
            <Pill strokeWidth={1.5} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink truncate">العلاجات</h2>
              {medications.length > 0 && (
                <AdherenceRing
                  taken={medAdherenceSummary.todayTakenDoses}
                  due={medAdherenceSummary.todayDueDoses}
                  className="shrink-0"
                />
              )}
            </div>
            {medications.length > 0 && (
              <GlassButton size="sm" onClick={openAddMed} aria-haspopup="dialog" aria-label="إضافة علاج" className="min-h-11 min-w-11 shrink-0 text-[var(--dr-aqua)]">
                <Plus strokeWidth={2} className="w-4 h-4" aria-hidden="true" />
              </GlassButton>
            )}
          </div>

          {medications.length === 0 ? (
            <EmptyState
              icon={Pill}
              title="لا علاجات أو مكملات"
              actionLabel="أضف أول علاج"
              onAction={openAddMed}
            />
          ) : (
            <>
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

          {medications.length > 0 && <AdherenceStrip14 medications={medications} todayCairoIso={todayCairoIso} />}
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
  );
};
