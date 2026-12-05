import React, { Suspense, lazy } from 'react';
import { m } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { Plus, ChevronDown, ChevronUp, BarChart3, Pill } from 'lucide-react';
import { SCRUB_BORDER, SCRUB_SPRING } from '../ui/scrub/tokens';
import { ErrorBoundary } from '../ErrorBoundary';
import { ChartLoadingFallback } from './DashboardShared';
import { MedicationAddForm } from './MedicationAddForm';
import { MedicationItemCard } from './MedicationItemCard';
import { EmptyState } from '../ui/EmptyState';
const MedicationConsumptionChart = lazy(() => import('../MedicationConsumptionChart').then((m) => ({ default: m.MedicationConsumptionChart })));
import type { DashboardController } from './useDashboardController';

export const MedicationsCard: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    medications, todayCairoIso, cardSurface, showMedChart, setShowMedChart, showAddMedForm, setShowAddMedForm, setShowMedAdvanced, medAdherenceSummary,
  } = d;
  return (
    <MotionMaxScope>
          {/* 2. Medications & Supplements (Clean Dedicated Card right below Water) */}
          <ErrorBoundary sectionTitle="العلاجات والمكملات" compact>
          <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
              <div className="flex items-baseline gap-2 flex-wrap">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Pill strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                  <span>العلاجات والمكملات</span>
                </h2>
                {medications.length > 0 && (
                  <span className="font-mono-tabular text-xs text-zinc-400">
                    <span
                      className={
                        medAdherenceSummary.takenTodayCount >= medAdherenceSummary.dueTodayCount &&
                        medAdherenceSummary.dueTodayCount > 0
                          ? 'text-[var(--dr-success)] font-bold'
                          : 'text-amber-300 font-semibold'
                      }
                    >
                      {medAdherenceSummary.takenTodayCount}/{medAdherenceSummary.dueTodayCount}
                    </span>
                    <span> · التزام {medAdherenceSummary.adherencePct}%</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <m.button
                  layout
                  transition={SCRUB_SPRING}
                  type="button"
                  aria-expanded={showAddMedForm}
                  onClick={() => {
                    setShowAddMedForm((v) => !v);
                    setShowMedAdvanced(false);
                  }}
                  className={`min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-full ${SCRUB_BORDER} bg-black text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                    showAddMedForm ? 'text-[var(--dr-aqua)] border-[var(--dr-aqua)]/40' : 'text-zinc-200 hover:text-[var(--dr-aqua)]'
                  }`}
                >
                  <m.span animate={{ rotate: showAddMedForm ? 45 : 0 }} transition={SCRUB_SPRING} className="flex">
                    <Plus strokeWidth={1.75} className="w-4 h-4" />
                  </m.span>
                  <m.span layout="position">{showAddMedForm ? 'إغلاق' : 'إضافة'}</m.span>
                </m.button>
              </div>
            </div>

{showAddMedForm && <MedicationAddForm d={d} />}
            {medications.length === 0 ? (
              <EmptyState
                icon={Pill}
                title="لا توجد علاجات أو مكملات مضافة بعد."
                actionLabel="أضف أول علاج"
                onAction={() => setShowAddMedForm(true)}
              />
            ) : (
              <div className="divide-y divide-white/[0.06]">
                <MedicationItemCard
                  language={d.language}
                  medications={d.medications}
                  onToggleMedication={d.onToggleMedication}
                  onToggleMedicationDate={d.onToggleMedicationDate}
                  onRefillMedication={d.onRefillMedication}
                  onUpdateMedication={d.onUpdateMedication}
                  onOpenAssistantWithPrompt={d.onOpenAssistantWithPrompt}
                  isFastingToday={Boolean(d.dailyRhythmPlan.isFastingToday)}
                  todayCairoIso={d.todayCairoIso}
                  medFajrMin={d.medFajrMin}
                  medMaghribMin={d.medMaghribMin}
                  setPendingDeleteMed={d.setPendingDeleteMed}
                  setDeleteMedStep={d.setDeleteMedStep}
                  setDeleteMedConfirmed={d.setDeleteMedConfirmed}
                  setShowEditMedAdvanced={d.setShowEditMedAdvanced}
                  editingMedId={d.editingMedId}
                  setEditingMedId={d.setEditingMedId}
                  editMedName={d.editMedName}
                  setEditMedName={d.setEditMedName}
                  editMedHour12={d.editMedHour12}
                  setEditMedHour12={d.setEditMedHour12}
                  editMedMinute={d.editMedMinute}
                  setEditMedMinute={d.setEditMedMinute}
                  editMedPeriod={d.editMedPeriod}
                  setEditMedPeriod={d.setEditMedPeriod}
                  editMedTimes24={d.editMedTimes24}
                  setEditMedTimes24={d.setEditMedTimes24}
                  editMedDaysOfWeek={d.editMedDaysOfWeek}
                  setEditMedDaysOfWeek={d.setEditMedDaysOfWeek}
                  editMedFastingPolicy={d.editMedFastingPolicy}
                  setEditMedFastingPolicy={d.setEditMedFastingPolicy}
                  editMedNote={d.editMedNote}
                  setEditMedNote={d.setEditMedNote}
                  setEditMedCourseEnd={d.setEditMedCourseEnd}
                  editMedRemainingDoses={d.editMedRemainingDoses}
                  setEditMedRemainingDoses={d.setEditMedRemainingDoses}
                  editMedRefillAlertDays={d.editMedRefillAlertDays}
                  setEditMedRefillAlertDays={d.setEditMedRefillAlertDays}
                  applyTime24To12hPicker={d.applyTime24To12hPicker}
                  medLockedIntervals={d.medLockedIntervals}
                  editMedLockedConflict={d.editMedLockedConflict}
                  editingStockMedId={d.editingStockMedId}
                  setEditingStockMedId={d.setEditingStockMedId}
                  editStockDosesInput={d.editStockDosesInput}
                  setEditStockDosesInput={d.setEditStockDosesInput}
                  editStockAlertDays={d.editStockAlertDays}
                  setEditStockAlertDays={d.setEditStockAlertDays}
                  last7CairoDays={d.last7CairoDays}
                />
              </div>
            )}
            {/* On-Demand 14-Day Consumption & Refill Forecast Analytics */}
            {medications.length > 0 && (
              <div className="pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setShowMedChart((v) => !v)}
                  className="min-h-[44px] sm:min-h-0 py-1 text-xs text-zinc-400 hover:text-[var(--dr-aqua)] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <BarChart3 strokeWidth={1.75} className="w-4 h-4" />
                  <span>تحليل 14 يوم وتوقع الشراء</span>
                  {showMedChart ? (
                    <ChevronUp strokeWidth={1.75} className="w-4 h-4" />
                  ) : (
                    <ChevronDown strokeWidth={1.75} className="w-4 h-4" />
                  )}
                </button>
                {showMedChart && (
                  <Suspense fallback={<ChartLoadingFallback />}>
                    <MedicationConsumptionChart
                      medications={medications}
                      todayCairoIso={todayCairoIso}
                    />
                  </Suspense>
                )}
              </div>
            )}
          </section>
          </ErrorBoundary>
    </MotionMaxScope>
  );
};
