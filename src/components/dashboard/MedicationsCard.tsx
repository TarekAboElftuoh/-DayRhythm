import React, { Suspense, lazy, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Pill } from 'lucide-react';
import { subscribeWidgetDeepLink } from '../../services/widgetDeepLinkBus';
import { ErrorBoundary } from '../ErrorBoundary';
import { GlassButton } from '../ui/GlassButton';
import { EmptyState } from '../ui/EmptyState';
import { useDeferredSheet } from '../ui/useDeferredSheet';
import { AdherenceRing } from '../medications/card/AdherenceRing';
import { AdherenceStrip14 } from '../medications/AdherenceStrip14';
import { FormSection } from '../medications/form/FormSection';
import { MedicationItemCard } from './MedicationItemCard';
import type { DashboardController } from './useDashboardController';

const loadMedEditor = () => import('./MedEditorSheet').then((m) => ({ default: m.MedEditorSheet }));
const MedEditorSheet = lazy(loadMedEditor);

export const MedicationsCard: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    medications, todayCairoIso, cardSurface, medAdherenceSummary, medEditor,
    openAddMed, openEditMed, closeMedEditor, last7CairoDays, nowMinutes, travelState,
    prayers, dailyRhythmPlan, lifeProfile, activeBlocks, medFajrMin, medMaghribMin,
    onToggleMedication, setPendingDeleteMed,
  } = d;

  const fallbackCtx = useMemo(
    () => ({ isFastingToday: Boolean(dailyRhythmPlan.isFastingToday), fajrMin: medFajrMin, maghribMin: medMaghribMin }),
    [dailyRhythmPlan.isFastingToday, medFajrMin, medMaghribMin]
  );

  const requestDelete = (med: (typeof medications)[number]) => setPendingDeleteMed(med);

  const mountMedEditor = useDeferredSheet(loadMedEditor, medEditor !== null);
  const historyId = useId();
  const [historyOpen, setHistoryOpen] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => subscribeWidgetDeepLink((link) => {
    if (link.kind !== 'next_dose') return false;
    sectionRef.current?.scrollIntoView?.({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    return true;
  }), []);

  return (
    <ErrorBoundary sectionTitle="العلاجات" compact>
      <section dir="rtl" ref={sectionRef} className={`min-w-0 rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="dr-phone-title text-base font-semibold text-ink flex items-center gap-2">
              <Pill strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" aria-hidden="true" />
              <span>العلاجات</span>
            </h2>
            {medications.length > 0 && (
              <button type="button" aria-label={`سجل الالتزام، جرعات اليوم ${medAdherenceSummary.todayTakenDoses} من ${medAdherenceSummary.todayDueDoses}`} aria-expanded={historyOpen} aria-controls={historyId}
                onClick={() => setHistoryOpen(open => !open)}
                className="dr-press flex min-h-11 min-w-11 items-center gap-1 rounded-xl">
                <AdherenceRing taken={medAdherenceSummary.todayTakenDoses} due={medAdherenceSummary.todayDueDoses} />
                <ChevronDown aria-hidden="true" className={`size-4 text-[var(--text-muted)] transition-transform duration-200 motion-reduce:transition-none ${historyOpen ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>
          {medications.length > 0 && (
            <GlassButton variant="primary" size="icon" onClick={openAddMed} aria-haspopup="dialog" aria-label="إضافة علاج" title="إضافة علاج">
              <Plus strokeWidth={2} className="w-4 h-4" aria-hidden="true" />
            </GlassButton>
          )}
        </header>

        <div id={historyId}>
          <FormSection show={historyOpen && medications.length > 0}>
            <AdherenceStrip14 medications={medications} todayCairoIso={todayCairoIso} />
          </FormSection>
        </div>
        <div className="mt-3">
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
        </div>
      </section>

      {mountMedEditor && (
        <ErrorBoundary sectionTitle="محرر العلاج" compact>
          <Suspense fallback={null}>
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
          </Suspense>
        </ErrorBoundary>
      )}
    </ErrorBoundary>
  );
};
