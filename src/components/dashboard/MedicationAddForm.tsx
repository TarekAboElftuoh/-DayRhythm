import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { MedicationAdvancedFields } from './MedicationAdvancedFields';
import {
  DayPaintRow,
  DoseTimeControls,
  FastingPolicyBar,
  NoteToggle,
  StockPill,
  estimateCourseEnd,
} from './MedicationFormControls';
import type { DashboardController } from './useDashboardController';

export const MedicationAddForm: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, onAddMedication, onOpenAssistantWithPrompt, todayCairoIso, setShowAddMedForm, showMedAdvanced, setShowMedAdvanced, newMedName, setNewMedName, newMedHour12, setNewMedHour12, newMedMinute, setNewMedMinute, newMedPeriod, setNewMedPeriod, newMedTimes24, setNewMedTimes24, newMedDaysOfWeek, setNewMedDaysOfWeek, newMedFastingPolicy, setNewMedFastingPolicy, newMedNote, setNewMedNote, newMedRemainingDoses, setNewMedRemainingDoses, setNewMedCourseEnd, newMedRefillAlertDays, setNewMedRefillAlertDays, applyTime24To12hPicker, newMedCurrentTime24, newMedConflict, newMedLockedConflict,
  } = d;
  const [noteOpen, setNoteOpen] = useState(false);
  const showNote = noteOpen || newMedNote.trim().length > 0;
  const plannedDoses = newMedTimes24.length > 0 ? newMedTimes24.length : 1;
  const courseEnd = estimateCourseEnd(newMedRemainingDoses, plannedDoses, newMedDaysOfWeek, todayCairoIso);
  return (
    <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newMedName.trim() || newMedLockedConflict) return;
                  const trimmedName = newMedName.trim();
                  const trimmedNote = newMedNote.trim();
                  const finalTimes =
                    newMedTimes24.length > 0 ? newMedTimes24 : [newMedCurrentTime24];
                  const parsedRem = newMedRemainingDoses.trim()
                    ? Math.max(0, Math.min(500, Math.round(Number(newMedRemainingDoses))))
                    : -1;
                  onAddMedication({
                    name: trimmedName,
                    time24: finalTimes[0],
                    times24: finalTimes,
                    daysOfWeek: newMedDaysOfWeek,
                    fastingPolicy: newMedFastingPolicy,
                    doseNote: trimmedNote || '',
                    courseEndDate: estimateCourseEnd(newMedRemainingDoses, finalTimes.length, newMedDaysOfWeek, todayCairoIso),
                    remainingDoses: Number.isFinite(parsedRem) ? parsedRem : -1,
                    totalDoses: Number.isFinite(parsedRem) ? parsedRem : -1,
                    refillAlertDays: newMedRefillAlertDays,
                  });

                  setNewMedName('');
                  setNewMedNote('');
                  setNewMedTimes24([]);
                  setNewMedDaysOfWeek([]);
                  setNewMedFastingPolicy('auto-nearest');
                  setNewMedCourseEnd('');
                  setNewMedRemainingDoses('');
                  setNewMedRefillAlertDays(3);
                  setNoteOpen(false);
                  setShowMedAdvanced(false);
                  setShowAddMedForm(false);
                }}
                className="rounded-xl border border-white/[0.1] bg-black/55 p-3 space-y-2.5 text-xs"
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newMedName}
                    onChange={(e) => setNewMedName(e.target.value)}
                    placeholder="اسم العلاج أو المكمل"
                    className="flex-1 min-w-0 rounded-xl border border-white/12 bg-black px-2.5 py-2 text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--dr-aqua)]"
                  />
                  <NoteToggle open={showNote} onToggle={() => setNoteOpen((v) => !v)} />
                </div>
                {showNote && (
                  <input
                    type="text"
                    value={newMedNote}
                    onChange={(e) => setNewMedNote(e.target.value)}
                    placeholder="ملاحظة (مثال: مع وجبة)"
                    className="w-full rounded-xl border border-white/12 bg-black px-2.5 py-1.5 text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--dr-aqua)]"
                  />
                )}

                <DoseTimeControls
                  language={language}
                  times24={newMedTimes24}
                  setTimes24={setNewMedTimes24}
                  hour12={newMedHour12}
                  minute={newMedMinute}
                  period={newMedPeriod}
                  setHour12={setNewMedHour12}
                  setMinute={setNewMedMinute}
                  setPeriod={setNewMedPeriod}
                  applyTime={applyTime24To12hPicker}
                  locked={d.medLockedIntervals}
                />

                {/* Fixed-height slot: always mounted, fades in/out so dragging never shifts the layout. */}
                <div
                  aria-hidden={!newMedConflict.hasConflict}
                  title={newMedConflict.warnings.join('\n')}
                  className={`h-6 flex items-center gap-1 overflow-hidden rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[11px] text-zinc-300 transition-opacity duration-150 ${
                    newMedConflict.hasConflict ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <AlertCircle strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                  <span role="status" className="truncate min-w-0 flex-1">
                    {newMedConflict.warnings[0] ? `تعارض: ${newMedConflict.warnings[0].replace(/^(يتعارض مع|يتداخل مع|يقع داخل)\s*/, '')}` : ''}
                  </span>
                  {newMedConflict.suggestedTime24 && newMedConflict.suggestedTime12Ar && (
                    <button
                      type="button"
                      tabIndex={newMedConflict.hasConflict ? 0 : -1}
                      onClick={() => {
                        applyTime24To12hPicker(
                          newMedConflict.suggestedTime24!,
                          setNewMedHour12,
                          setNewMedMinute,
                          setNewMedPeriod
                        );
                        if (newMedTimes24.length > 0) {
                          setNewMedTimes24([newMedConflict.suggestedTime24!]);
                        }
                      }}
                      className="shrink-0 font-mono-tabular font-semibold text-[var(--dr-aqua)] hover:underline cursor-pointer"
                    >
                      ← {newMedConflict.suggestedTime12Ar}
                    </button>
                  )}
                  <button
                    type="button"
                    tabIndex={newMedConflict.hasConflict ? 0 : -1}
                    aria-label="ناقش مع Gemini"
                    title="ناقش مع Gemini"
                    onClick={() => {
                      const medLabel = newMedName.trim() || 'علاج جديد';
                      const pickedLabel = formatTime24To12h(newMedCurrentTime24, 'ar');
                      const conflictList = newMedConflict.warnings.join('، ');
                      onOpenAssistantWithPrompt(
                        `عاوز أضيف «${medLabel}»${newMedNote.trim() ? ` (${newMedNote.trim()})` : ''} الساعة ${pickedLabel}، بس النظام نبّهني إن فيه تعارض: ${conflictList}. ناقشني واقترح أنسب ميعاد علمي متوافق مع الصلاة والنوم والصيام والتقويم، ولما أوافق احجزه في التقويم.`
                      );
                    }}
                    className="shrink-0 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    ✨
                  </button>
                </div>

                <div className="space-y-1">
                  <StockPill value={newMedRemainingDoses} onChange={setNewMedRemainingDoses} />
                  {courseEnd && (
                    <p className="text-center text-xs font-mono-tabular text-zinc-500">ينتهي تقريباً {courseEnd}</p>
                  )}
                </div>

                <DayPaintRow days={newMedDaysOfWeek} setDays={setNewMedDaysOfWeek} />
                <FastingPolicyBar value={newMedFastingPolicy} onChange={setNewMedFastingPolicy} />

                <button
                  type="button"
                  onClick={() => setShowMedAdvanced((v) => !v)}
                  aria-expanded={showMedAdvanced}
                  className="text-xs text-zinc-400 hover:text-[var(--dr-aqua)] flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span>خيارات إضافية {showMedAdvanced ? '▴' : '▾'}</span>
                </button>

                <MedicationAdvancedFields d={d} />
              </form>
    </>
  );
};
