import React from 'react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { LockedConflictNotice } from './MedicationFormControls';

export const MedicationAdvancedFields: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onOpenAssistantWithPrompt, setShowAddMedForm, showMedAdvanced, setShowMedAdvanced, newMedName, newMedNote, newMedRefillAlertDays, setNewMedRefillAlertDays, newMedCurrentTime24, newMedLockedConflict,
  } = d;
  return (
    <>
                {showMedAdvanced && (
                  <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                      <span>تنبيه قبل النفاد:</span>
                      <div className="flex items-center gap-1">
                        {[2, 3, 5, 7].map((days) => (
                          <button
                            key={days}
                            type="button"
                            onClick={() => setNewMedRefillAlertDays(days)}
                            className={`px-2 py-0.5 rounded-lg border text-[11px] cursor-pointer ${
                              newMedRefillAlertDays === days
                                ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] font-bold'
                                : 'border-white/10 text-zinc-400 hover:text-white'
                            }`}
                          >
                            {days} ي
                          </button>
                        ))}
                      </div>
                    </div>                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => {
                      const medLabel = newMedName.trim() || 'علاج أو مكمل جديد';
                      const pickedLabel = formatTime24To12h(newMedCurrentTime24, 'ar');
                      onOpenAssistantWithPrompt(
                        `هل ميعاد الساعة ${pickedLabel} مناسب لـ «${medLabel}»${newMedNote.trim() ? ` (${newMedNote.trim()})` : ''}؟ راجع توافقه مع الصلوات والنوم والصيام وجدولي في التقويم وأخبرني علمياً قبل تثبيته.`
                      );
                    }}
                    className="text-[11px] text-[var(--dr-aqua)] hover:underline cursor-pointer"
                  >
                    اسأل Gemini
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddMedForm(false);
                        setShowMedAdvanced(false);
                      }}
                      className="px-2.5 py-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                    >
                      إلغاء
                    </button>
                    {newMedLockedConflict ? (
                      <LockedConflictNotice conflict={newMedLockedConflict} />
                    ) : (
                      <button
                        type="submit"
                        disabled={!newMedName.trim()}
                        className="px-3 py-1 rounded-lg bg-[var(--dr-aqua)] text-black font-bold disabled:opacity-40 cursor-pointer"
                      >
                        حفظ
                      </button>
                    )}
                  </div>
                </div>
    </>
  );
};
