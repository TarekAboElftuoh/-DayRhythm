import React, { useState } from 'react';
import type { MedicationItem } from '../../types/dayrhythm';
import { resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import { MedicationEditAdvanced } from './MedicationEditAdvanced';
import {
  DayPaintRow,
  DoseTimeControls,
  FastingPolicyBar,
  NoteToggle,
  StockPill,
  estimateCourseEnd,
} from './MedicationFormControls';
import type { DashboardController } from './useDashboardController';

export const MedicationEditForm: React.FC<{ d: DashboardController; med: MedicationItem; doseTimes: string[]; resolvedMed: ReturnType<typeof resolveMedicationDosesForDay>; takenDoses: string[] }> = ({ d, med, doseTimes, resolvedMed, takenDoses }) => {
  const {
    language, onUpdateMedication, calendarConnected, onExecuteCalendarActions, todayCairoIso, editingMedId, setEditingMedId, editMedName, setEditMedName, editMedHour12, setEditMedHour12, editMedMinute, setEditMedMinute, editMedPeriod, setEditMedPeriod, editMedTimes24, setEditMedTimes24, editMedDaysOfWeek, setEditMedDaysOfWeek, editMedFastingPolicy, setEditMedFastingPolicy, editMedNote, setEditMedNote, editMedRemainingDoses, setEditMedRemainingDoses, editMedRefillAlertDays, applyTime24To12hPicker, editMedLockedConflict,
  } = d;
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
            if (calendarConnected && med.calendarEventId) {
              const DAY_CODE_MAP = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
              const byDays =
                editMedDaysOfWeek.length > 0
                  ? editMedDaysOfWeek.map((d) => DAY_CODE_MAP[d]).filter(Boolean)
                  : undefined;
              void onExecuteCalendarActions([
                {
                  operation: 'update',
                  eventId: med.calendarEventId,
                  calendarId: 'primary',
                  title: `💊 ⏰ ${editMedName.trim()}`,
                  dateIso: todayCairoIso,
                  startTime24: finalTimes[0],
                  durationMinutes: 15,
                  recurrenceRule: byDays && byDays.length > 0 ? 'WEEKLY' : 'DAILY',
                  byDays,
                  description: editMedNote.trim()
                    ? `موعد علاج/مكمل: ${editMedName.trim()} · ${editMedNote.trim()}`
                    : `موعد علاج/مكمل مجدول عبر إيقاع اليوم | DayRhythm`,
                },
              ]);
            }
            setEditingMedId(null);
          }}
          className="mt-2.5 rounded-xl border border-[#7FFFD4]/30 bg-black/70 p-3 space-y-2.5 text-xs"
        >
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={editMedName}
              onChange={(e) => setEditMedName(e.target.value)}
              placeholder="اسم العلاج أو المكمل"
              className="flex-1 min-w-0 rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-white focus:outline-none focus:border-[#7FFFD4]"
            />
            <NoteToggle open={showNote} onToggle={() => setNoteOpen((v) => !v)} />
          </div>
          {showNote && (
            <input
              type="text"
              value={editMedNote}
              onChange={(e) => setEditMedNote(e.target.value)}
              placeholder="ملاحظة (مثال: مع وجبة)"
              className="w-full rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-white focus:outline-none focus:border-[#7FFFD4]"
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
            locked={d.medLockedIntervals}
          />

          <div className="space-y-1">
            <StockPill value={editMedRemainingDoses} onChange={setEditMedRemainingDoses} />
            {courseEnd && (
              <p className="text-center text-[10px] font-mono-tabular text-zinc-500">ينتهي تقريباً {courseEnd}</p>
            )}
          </div>

          <DayPaintRow days={editMedDaysOfWeek} setDays={setEditMedDaysOfWeek} />
          <FastingPolicyBar value={editMedFastingPolicy} onChange={setEditMedFastingPolicy} />

          <MedicationEditAdvanced d={d} med={med} doseTimes={doseTimes} resolvedMed={resolvedMed} takenDoses={takenDoses} />
        </form>
      )}
    </>
  );
};
