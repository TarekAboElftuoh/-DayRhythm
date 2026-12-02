import React, { useState } from 'react';
import type { AppLanguage, MedicationActionProposal, MedicationFastingPolicy, MedicationItem } from '../../types/dayrhythm';
import { resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import type { MedLockedInterval } from './medLockedAnchors';
import { MedicationEditAdvanced } from './MedicationEditAdvanced';
import {
  DayPaintRow,
  DoseTimeControls,
  FastingPolicyBar,
  NoteToggle,
  StockPill,
  estimateCourseEnd,
} from './MedicationFormControls';

export interface MedicationEditFormProps {
  language: AppLanguage;
  onUpdateMedication?: (input: MedicationActionProposal) => void;
  onToggleMedication: (id: string, doseTime24?: string) => void;
  onOpenAssistantWithPrompt: (prompt: string) => void;
  todayCairoIso: string;
  editingMedId: string | null;
  setEditingMedId: React.Dispatch<React.SetStateAction<string | null>>;
  editMedName: string;
  setEditMedName: React.Dispatch<React.SetStateAction<string>>;
  editMedHour12: number;
  setEditMedHour12: React.Dispatch<React.SetStateAction<number>>;
  editMedMinute: string;
  setEditMedMinute: React.Dispatch<React.SetStateAction<string>>;
  editMedPeriod: 'AM' | 'PM';
  setEditMedPeriod: React.Dispatch<React.SetStateAction<'AM' | 'PM'>>;
  editMedTimes24: string[];
  setEditMedTimes24: React.Dispatch<React.SetStateAction<string[]>>;
  editMedDaysOfWeek: number[];
  setEditMedDaysOfWeek: React.Dispatch<React.SetStateAction<number[]>>;
  editMedFastingPolicy: MedicationFastingPolicy;
  setEditMedFastingPolicy: React.Dispatch<React.SetStateAction<MedicationFastingPolicy>>;
  editMedNote: string;
  setEditMedNote: React.Dispatch<React.SetStateAction<string>>;
  editMedRemainingDoses: string;
  setEditMedRemainingDoses: React.Dispatch<React.SetStateAction<string>>;
  editMedRefillAlertDays: number;
  applyTime24To12hPicker: (
    time24: string,
    setHour12: React.Dispatch<React.SetStateAction<number>>,
    setMinute: React.Dispatch<React.SetStateAction<string>>,
    setPeriod: React.Dispatch<React.SetStateAction<'AM' | 'PM'>>
  ) => void;
  medLockedIntervals: MedLockedInterval[];
  editMedLockedConflict: { time24: string; anchorLabel: string } | null;
  med: MedicationItem;
  doseTimes: string[];
  resolvedMed: ReturnType<typeof resolveMedicationDosesForDay>;
  takenDoses: string[];
}

export const MedicationEditForm: React.FC<MedicationEditFormProps> = ({
  language,
  onUpdateMedication,
  onToggleMedication,
  onOpenAssistantWithPrompt,
  todayCairoIso,
  editingMedId,
  setEditingMedId,
  editMedName,
  setEditMedName,
  editMedHour12,
  setEditMedHour12,
  editMedMinute,
  setEditMedMinute,
  editMedPeriod,
  setEditMedPeriod,
  editMedTimes24,
  setEditMedTimes24,
  editMedDaysOfWeek,
  setEditMedDaysOfWeek,
  editMedFastingPolicy,
  setEditMedFastingPolicy,
  editMedNote,
  setEditMedNote,
  editMedRemainingDoses,
  setEditMedRemainingDoses,
  editMedRefillAlertDays,
  applyTime24To12hPicker,
  medLockedIntervals,
  editMedLockedConflict,
  med,
  doseTimes,
  resolvedMed,
  takenDoses,
}) => {
  const [noteOpen, setNoteOpen] = useState(false);
  const showNote = noteOpen || editMedNote.trim().length > 0;
  const plannedDoses = editMedTimes24.length > 0 ? editMedTimes24.length : 1;
  const courseEnd = estimateCourseEnd(editMedRemainingDoses, plannedDoses, editMedDaysOfWeek, todayCairoIso);
  return (
    <>
      {editingMedId === med.id && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!editMedName.trim() || editMedLockedConflict) return;
            let h24 = editMedHour12 % 12;
            if (editMedPeriod === 'PM') h24 += 12;
            const mClamped = Math.max(0, Math.min(59, Math.round(Number(editMedMinute) || 0)));
            const currentPicked24 = `${String(h24).padStart(2, '0')}:${String(mClamped).padStart(2, '0')}`;
            const finalTimes = editMedTimes24.length > 0 ? editMedTimes24 : [currentPicked24];
            const parsedRem = editMedRemainingDoses.trim()
              ? Math.max(0, Math.min(500, Math.round(Number(editMedRemainingDoses))))
              : -1;
            onUpdateMedication?.({
              operation: 'update',
              medicationId: med.id,
              name: editMedName.trim(),
              time24: finalTimes[0],
              times24: finalTimes,
              daysOfWeek: editMedDaysOfWeek,
              fastingPolicy: editMedFastingPolicy,
              doseNote: editMedNote.trim(),
              courseEndDate: estimateCourseEnd(editMedRemainingDoses, finalTimes.length, editMedDaysOfWeek, todayCairoIso),
              remainingDoses: Number.isFinite(parsedRem) ? parsedRem : -1,
              refillAlertDays: editMedRefillAlertDays,
            });
            setEditingMedId(null);
          }}
          className="mt-2.5 rounded-xl border border-[var(--dr-aqua)]/30 bg-black/70 p-3 space-y-2.5 text-xs"
        >
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={editMedName}
              onChange={(e) => setEditMedName(e.target.value)}
              placeholder="اسم العلاج أو المكمل"
              className="flex-1 min-w-0 rounded-xl border border-white/15 bg-black px-2.5 py-1.5 text-white focus:outline-none focus:border-[var(--dr-aqua)]"
            />
            <NoteToggle open={showNote} onToggle={() => setNoteOpen((v) => !v)} />
          </div>
          {showNote && (
            <input
              type="text"
              value={editMedNote}
              onChange={(e) => setEditMedNote(e.target.value)}
              placeholder="ملاحظة (مثال: مع وجبة)"
              className="w-full rounded-xl border border-white/15 bg-black px-2.5 py-1.5 text-white focus:outline-none focus:border-[var(--dr-aqua)]"
            />
          )}

          <DoseTimeControls
            language={language}
            times24={editMedTimes24}
            setTimes24={setEditMedTimes24}
            hour12={editMedHour12}
            minute={editMedMinute}
            period={editMedPeriod}
            setHour12={setEditMedHour12}
            setMinute={setEditMedMinute}
            setPeriod={setEditMedPeriod}
            applyTime={applyTime24To12hPicker}
            locked={medLockedIntervals}
          />

          <div className="space-y-1">
            <StockPill value={editMedRemainingDoses} onChange={setEditMedRemainingDoses} />
            {courseEnd && (
              <p className="text-center text-xs font-mono-tabular text-zinc-500">ينتهي تقريباً {courseEnd}</p>
            )}
          </div>

          <DayPaintRow days={editMedDaysOfWeek} setDays={setEditMedDaysOfWeek} />
          <FastingPolicyBar value={editMedFastingPolicy} onChange={setEditMedFastingPolicy} />

          <MedicationEditAdvanced
            language={language}
            onToggleMedication={onToggleMedication}
            onOpenAssistantWithPrompt={onOpenAssistantWithPrompt}
            setEditingMedId={setEditingMedId}
            editMedName={editMedName}
            editMedLockedConflict={editMedLockedConflict}
            med={med}
            doseTimes={doseTimes}
            resolvedMed={resolvedMed}
            takenDoses={takenDoses}
          />
        </form>
      )}
    </>
  );
};
