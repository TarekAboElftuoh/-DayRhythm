import React from 'react';
import { Check, Circle, Sparkles } from 'lucide-react';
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
            const doseDone = takenDoses.includes(dose.originalTime24);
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
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border font-mono-tabular text-xs cursor-pointer transition-colors ${
                  doseDone
                    ? 'border-[var(--dr-success)]/45 bg-[var(--dr-success)]/15 text-[var(--dr-success)] font-semibold'
                    : dose.wasShifted
                      ? 'border-[#7FFFD4]/40 bg-[#7FFFD4]/10 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/40 [html.theme-sun_&]:bg-[#0a7a61]/10 [html.theme-sun_&]:text-[#0a7a61]'
                      : 'border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] text-zinc-300 [html.theme-sun_&]:text-zinc-700 hover:border-white/20 [html.theme-sun_&]:hover:border-black/20'
                }`}
              >
                {doseDone ? (
                  <Check strokeWidth={2} className="w-3 h-3 shrink-0" />
                ) : (
                  <Circle strokeWidth={1.75} className="w-3 h-3 shrink-0 opacity-60" />
                )}
                <span>{formatTime24To12h(dose.effectiveTime24, language)}</span>
                {dose.wasShifted && <span className="text-[10px] opacity-80">صيام</span>}
              </button>
            );
          })}
          {resolvedMed.skippedCount > 0 && (
            <span className="text-xs text-amber-300/80 [html.theme-sun_&]:text-amber-700">
              (تخطي {resolvedMed.skippedCount} للصيام)
            </span>
          )}
        </div>
      )}

      {doseTimes.length === 0 && (
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
          <span>بدون ميعاد محدد</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 [html.theme-sun_&]:border-black/10">
        <button
          type="button"
          onClick={() =>
            onOpenAssistantWithPrompt(
              `عاوز أحدد أنسب ميعاد علمي لـ «${editMedName.trim() || med.name}» — راجع تقويمي والذاكرة ولو مش متسجل ابحث علمياً واقترح عليّ التوقيت الأفضل قبل التثبيت`
            )
          }
          className="min-h-[44px] inline-flex items-center gap-1.5 px-2 rounded-xl text-xs text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61] hover:underline cursor-pointer"
        >
          <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
          <span>اسأل Gemini</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEditingMedId(null)}
            className="min-h-[44px] px-3 rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 text-zinc-400 hover:text-white [html.theme-sun_&]:text-zinc-600 [html.theme-sun_&]:hover:text-black cursor-pointer transition-colors"
          >
            إلغاء
          </button>
          {editMedLockedConflict ? (
            <LockedConflictNotice conflict={editMedLockedConflict} />
          ) : (
            <button
              type="submit"
              disabled={!editMedName.trim()}
              className="min-h-[44px] px-4 rounded-xl bg-[#7FFFD4] text-black [html.theme-sun_&]:bg-[#0a7a61] [html.theme-sun_&]:text-white font-semibold disabled:opacity-40 cursor-pointer transition-opacity"
            >
              حفظ التعديل
            </button>
          )}
        </div>
      </div>
    </>
  );
};
