import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import type { CalendarActionProposal } from '../../types/dayrhythm';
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
    language, onAddMedication, calendarConnected, onExecuteCalendarActions, onOpenAssistantWithPrompt, todayCairoIso, setShowAddMedForm, showMedAdvanced, setShowMedAdvanced, newMedName, setNewMedName, newMedHour12, setNewMedHour12, newMedMinute, setNewMedMinute, newMedPeriod, setNewMedPeriod, newMedTimes24, setNewMedTimes24, newMedDaysOfWeek, setNewMedDaysOfWeek, newMedFastingPolicy, setNewMedFastingPolicy, newMedNote, setNewMedNote, newMedRemainingDoses, setNewMedRemainingDoses, setNewMedCourseEnd, newMedRefillAlertDays, setNewMedRefillAlertDays, newMedSyncCalendar, applyTime24To12hPicker, newMedCurrentTime24, newMedConflict, newMedLockedConflict,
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

                  if (calendarConnected && newMedSyncCalendar) {
                    const DAY_CODE_MAP = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
                    const byDays =
                      newMedDaysOfWeek.length > 0
                        ? newMedDaysOfWeek.map((d) => DAY_CODE_MAP[d]).filter(Boolean)
                        : undefined;
                    const calendarActions: CalendarActionProposal[] = finalTimes.map((t24) => ({
                      operation: 'create',
                      calendarId: 'primary',
                      title: `💊 ⏰ ${trimmedName}`,
                      dateIso: todayCairoIso,
                      startTime24: t24,
                      durationMinutes: 15,
                      recurrenceRule: byDays && byDays.length > 0 ? 'WEEKLY' : 'DAILY',
                      byDays,
                      description: trimmedNote
                        ? `موعد علاج/مكمل: ${trimmedName} · ${trimmedNote}`
                        : `موعد علاج/مكمل مجدول عبر إيقاع اليوم | DayRhythm`,
                    }));
                    void onExecuteCalendarActions(calendarActions);
                  }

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
                    className="flex-1 min-w-0 rounded-lg border border-white/12 bg-black px-2.5 py-2 text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#7FFFD4]"
                  />
                  <NoteToggle open={showNote} onToggle={() => setNoteOpen((v) => !v)} />
                </div>
                {showNote && (
                  <input
                    type="text"
                    value={newMedNote}
                    onChange={(e) => setNewMedNote(e.target.value)}
                    placeholder="ملاحظة (مثال: مع وجبة)"
                    className="w-full rounded-lg border border-white/12 bg-black px-2.5 py-1.5 text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#7FFFD4]"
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

                {newMedConflict.hasConflict && (
                  <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-2.5 space-y-2 text-[11px] text-amber-100">
                    <div className="flex items-start gap-1.5 font-semibold text-amber-200">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                      <span>تعارض محتمل مع جدولك:</span>
                    </div>
                    <ul className="space-y-0.5 pr-4 list-disc text-[11px] text-amber-100/90">
                      {newMedConflict.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {newMedConflict.suggestedTime24 && newMedConflict.suggestedTime12Ar && (
                        <button
                          type="button"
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
                          className="px-2.5 py-1 rounded-lg bg-[#7FFFD4] text-black text-[11px] font-bold hover:bg-[#66eec2] cursor-pointer"
                        >
                          تطبيق {newMedConflict.suggestedTime12Ar}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const medLabel = newMedName.trim() || 'علاج جديد';
                          const pickedLabel = formatTime24To12h(newMedCurrentTime24, 'ar');
                          const conflictList = newMedConflict.warnings.join('، ');
                          onOpenAssistantWithPrompt(
                            `عاوز أضيف «${medLabel}»${newMedNote.trim() ? ` (${newMedNote.trim()})` : ''} الساعة ${pickedLabel}، بس النظام نبّهني إن فيه تعارض: ${conflictList}. ناقشني واقترح أنسب ميعاد علمي متوافق مع الصلاة والنوم والصيام والتقويم، ولما أوافق احجزه في التقويم.`
                          );
                        }}
                        className="px-2.5 py-1 rounded-lg border border-amber-300/45 bg-black/50 text-amber-200 hover:text-white text-[11px] font-semibold cursor-pointer"
                      >
                        ناقش مع Gemini
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <StockPill value={newMedRemainingDoses} onChange={setNewMedRemainingDoses} />
                  {courseEnd && (
                    <p className="text-center text-[10px] font-mono-tabular text-zinc-500">ينتهي تقريباً {courseEnd}</p>
                  )}
                </div>

                <DayPaintRow days={newMedDaysOfWeek} setDays={setNewMedDaysOfWeek} />
                <FastingPolicyBar value={newMedFastingPolicy} onChange={setNewMedFastingPolicy} />

                <button
                  type="button"
                  onClick={() => setShowMedAdvanced((v) => !v)}
                  aria-expanded={showMedAdvanced}
                  className="text-[11px] text-zinc-400 hover:text-[#7FFFD4] flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span>خيارات إضافية {showMedAdvanced ? '▴' : '▾'}</span>
                </button>

                <MedicationAdvancedFields d={d} />
              </form>
    </>
  );
};
