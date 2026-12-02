import React from 'react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { AppLanguage, MedicationItem } from '../../types/dayrhythm';
import { resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import { LockedConflictNotice } from './MedicationFormControls';

export interface MedicationEditAdvancedProps {
  language: AppLanguage;
  onToggleMedication: (id: string, doseTime24?: string) => void;
  onOpenAssistantWithPrompt: (prompt: string) => void;
  setEditingMedId: React.Dispatch<React.SetStateAction<string | null>>;
  editMedName: string;
  editMedLockedConflict: { time24: string; anchorLabel: string } | null;
  med: MedicationItem;
  doseTimes: string[];
  resolvedMed: ReturnType<typeof resolveMedicationDosesForDay>;
  takenDoses: string[];
}

export const MedicationEditAdvanced: React.FC<MedicationEditAdvancedProps> = ({
  language,
  onToggleMedication,
  onOpenAssistantWithPrompt,
  setEditingMedId,
  editMedName,
  editMedLockedConflict,
  med,
  doseTimes,
  resolvedMed,
  takenDoses,
}) => {
  return (
    <>
      {doseTimes.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {resolvedMed.doses.map((dose) => {
            const doseDone =
              takenDoses.includes(dose.originalTime24) ||
              takenDoses.includes(dose.effectiveTime24);
            return (
              <button
                key={dose.originalTime24}
                type="button"
                onClick={() => onToggleMedication(med.id, dose.originalTime24)}
                title={
                  dose.wasShifted
                    ? `الموعد الأصلي: ${formatTime24To12h(dose.originalTime24, language)}`
                    : undefined
                }
                className={`px-2 py-0.5 rounded-xl border font-mono-tabular text-xs cursor-pointer transition-colors ${
                  doseDone
                    ? 'border-[var(--dr-success)]/45 bg-[var(--dr-success)]/15 text-[var(--dr-success)] font-bold'
                    : dose.wasShifted
                      ? 'border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] hover:border-[var(--dr-aqua)]/60'
                      : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:border-[var(--dr-aqua)]/45'
                }`}
              >
                {formatTime24To12h(dose.effectiveTime24, language)}{' '}
                {dose.wasShifted ? '(صيام) ' : ''}
                {doseDone ? '✓' : '○'}
              </button>
            );
          })}
          {resolvedMed.skippedCount > 0 && (
            <span className="text-xs text-amber-300/80">
              (تخطي {resolvedMed.skippedCount} للصيام)
            </span>
          )}
        </div>
      )}

      {doseTimes.length === 0 && (
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
          <span>بدون ميعاد محدد</span>
          <button
            type="button"
            onClick={() =>
              onOpenAssistantWithPrompt(
                `عاوز أحدد أنسب ميعاد علمي لـ «${med.name}» — راجع تقويمي والذاكرة ولو مش متسجل ابحث علمياً واقترح عليّ التوقيت الأفضل قبل التثبيت`
              )
            }
            className="text-[var(--dr-aqua)] hover:underline font-medium cursor-pointer"
          >
            اسأل Gemini ←
          </button>
        </div>
      )}

      <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-white/[0.08]">
        <button
          type="button"
          onClick={() => setEditingMedId(null)}
          className="px-2.5 py-1 rounded-xl text-zinc-400 hover:text-white cursor-pointer"
        >
          إلغاء
        </button>
        {editMedLockedConflict ? (
          <LockedConflictNotice conflict={editMedLockedConflict} />
        ) : (
          <button
            type="submit"
            disabled={!editMedName.trim()}
            className="px-3 py-1 rounded-xl bg-[var(--dr-aqua)] text-black font-bold disabled:opacity-40 cursor-pointer"
          >
            حفظ التعديل
          </button>
        )}
      </div>
    </>
  );
};
