import React, { useEffect, useMemo, useRef } from 'react';
import { Plus, Pill } from 'lucide-react';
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
      <section dir="rtl" ref={sectionRef} className={`min-w-0 space-y-4 rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-1">
            <h2 className="text-lg font-semibold text-ink">العلاجات</h2>
            {medications.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <span>جرعات اليوم</span>
                <AdherenceRing taken={medAdherenceSummary.todayTakenDoses} due={medAdherenceSummary.todayDueDoses} />
              </div>
            )}
          </div>
          {medications.length > 0 && (
            <GlassButton size="sm" onClick={openAddMed} aria-haspopup="dialog" icon={<Plus className="size-4" />}>
              إضافة علاج
            </GlassButton>
          )}
        </header>

        {medications.length === 0 ? (
          <EmptyState
            icon={Pill}
            title="لا علاجات أو مكملات"
            actionLabel="أضف أول علاج"
            onAction={openAddMed}
          />
        ) : (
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
        )}

        {medications.length > 0 && (
          <details className="border-t border-hairline">
            <summary className="min-h-11 cursor-pointer content-center text-sm font-medium text-ink">سجل الالتزام</summary>
            <AdherenceStrip14 medications={medications} todayCairoIso={todayCairoIso} />
          </details>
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
  );
};
