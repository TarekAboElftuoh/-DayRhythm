import React, { useRef } from 'react';
import { m, useDragControls } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { Trash2, CheckCircle2, Circle, Pencil } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { ARABIC_WEEKDAYS, resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import type { MedicationItem } from '../../types/dayrhythm';
import { MedicationEditForm, type MedicationEditFormProps } from './MedicationEditForm';
import { MedicationItemFooter, type MedicationItemFooterProps } from './MedicationItemFooter';

/**
 * Swipe-to-take row. Drag starts only from the name button (via dragControls), so taps on the
 * take / edit / delete buttons never begin a swipe and never trigger the swipe-take handler.
 */
const SwipeTakeRow: React.FC<{
  enabled: boolean;
  onSwipeTake: () => void;
  children: (
    startDrag: (e: React.PointerEvent) => void,
    guardTap: <T extends unknown[]>(fn: (...args: T) => void) => (...args: T) => void
  ) => React.ReactNode;
}> = ({ enabled, onSwipeTake, children }) => {
  const controls = useDragControls();
  // A swipe ends with a click on the name button under the finger; that click must not also toggle.
  const suppressTapUntilRef = useRef(0);
  const guardTap = <T extends unknown[]>(fn: (...args: T) => void) =>
    (...args: T) => {
      if (performance.now() < suppressTapUntilRef.current) return;
      fn(...args);
    };
  return (
    <MotionMaxScope>
      <m.div
        drag="x"
        dragControls={controls}
        dragListener={false}
        dragDirectionLock
        dragSnapToOrigin
        dragElastic={0.25}
        dragConstraints={{ left: -120, right: 120 }}
        onDragEnd={(_, info) => {
          if (Math.abs(info.offset.x) > 8) suppressTapUntilRef.current = performance.now() + 350;
          if (enabled && Math.abs(info.offset.x) > 90) onSwipeTake();
        }}
        style={{ touchAction: 'pan-y' }}
        className="flex items-center justify-between gap-2"
      >
        {children((e) => {
          // 28px edge zone belongs to the system back gesture.
          if (e.clientX >= 28 && e.clientX <= window.innerWidth - 28) controls.start(e);
        }, guardTap)}
      </m.div>
    </MotionMaxScope>
  );
};

export type MedicationItemCardProps =
  Omit<MedicationEditFormProps, 'med' | 'doseTimes' | 'resolvedMed' | 'takenDoses'> &
  Omit<MedicationItemFooterProps, 'med' | 'doseTimes' | 'takenToday'> & {
    medications: MedicationItem[];
    isFastingToday: boolean;
    medFajrMin: number;
    medMaghribMin: number;
    setPendingDeleteMed: React.Dispatch<React.SetStateAction<MedicationItem | null>>;
    setDeleteMedStep: React.Dispatch<React.SetStateAction<1 | 2>>;
    setDeleteMedConfirmed: React.Dispatch<React.SetStateAction<boolean>>;
    setShowEditMedAdvanced: React.Dispatch<React.SetStateAction<boolean>>;
    setEditMedCourseEnd: React.Dispatch<React.SetStateAction<string>>;
    setEditMedRefillAlertDays: React.Dispatch<React.SetStateAction<number>>;
  };

export const MedicationItemCard = React.memo(function MedicationItemCard(props: MedicationItemCardProps) {
  const {
    language, medications, onToggleMedication, onToggleMedicationDate, onRefillMedication, onUpdateMedication, onOpenAssistantWithPrompt,
    isFastingToday, todayCairoIso, setPendingDeleteMed, setDeleteMedStep, setDeleteMedConfirmed, setShowEditMedAdvanced,
    editingMedId, setEditingMedId, editMedName, setEditMedName, editMedHour12, setEditMedHour12, editMedMinute, setEditMedMinute,
    editMedPeriod, setEditMedPeriod, editMedTimes24, setEditMedTimes24, editMedDaysOfWeek, setEditMedDaysOfWeek,
    editMedFastingPolicy, setEditMedFastingPolicy, editMedNote, setEditMedNote, setEditMedCourseEnd,
    editMedRemainingDoses, setEditMedRemainingDoses, editMedRefillAlertDays, setEditMedRefillAlertDays,
    applyTime24To12hPicker, medFajrMin, medMaghribMin, medLockedIntervals, editMedLockedConflict,
    editingStockMedId, setEditingStockMedId, editStockDosesInput, setEditStockDosesInput, editStockAlertDays, setEditStockAlertDays, last7CairoDays,
  } = props;
  return (
    <>
                {medications.map((med) => {
                  const doseTimes =
                    med.times24 && med.times24.length > 0
                      ? med.times24
                      : med.time24
                        ? [med.time24]
                        : [];
                  const resolvedMed = resolveMedicationDosesForDay(med, last7CairoDays[last7CairoDays.length - 1]?.ctx ?? {
                    isFastingToday,
                    fajrMin: medFajrMin,
                    maghribMin: medMaghribMin,
                  });
                  const takenDoses =
                    med.takenDateKey === todayCairoIso ? med.takenDosesToday ?? [] : [];
                  const takenToday =
                    med.takenDateKey === todayCairoIso &&
                    (doseTimes.length <= 1 || doseTimes.every((t) => takenDoses.includes(t)));
                  const daysLabel =
                    med.daysOfWeek && med.daysOfWeek.length > 0
                      ? med.daysOfWeek
                          .map((d) => ARABIC_WEEKDAYS.find((w) => w.id === d)?.shortAr ?? '')
                          .filter(Boolean)
                          .join('، ')
                      : '';

                  return (
                    <div
                      key={med.id}
                      className={`py-3 first:pt-0 last:pb-0 text-xs transition-opacity ${
                        takenToday ? 'opacity-85' : ''
                      }`}
                    >
                      <SwipeTakeRow enabled={!takenToday} onSwipeTake={() => onToggleMedication(med.id)}>
                        {(startDrag, guardTap) => (
                          <>
                        <button
                          type="button"
                          onPointerDown={startDrag}
                          onClick={guardTap(() => onToggleMedication(med.id))}
                          className="flex items-center gap-2 cursor-pointer text-end min-w-0 flex-1"
                          title={med.doseNote || undefined}
                        >
                          <span className={`font-semibold truncate ${takenToday ? 'text-[var(--dr-success)]' : 'text-zinc-100'}`}>
                            {med.name}
                          </span>
                          {doseTimes.length === 1 && resolvedMed.doses.length === 0 && resolvedMed.skippedCount > 0 && (
                            <span className="text-xs text-amber-300/80 shrink-0">
                              · متخطى (صيام)
                            </span>
                          )}
                          {doseTimes.length === 1 && resolvedMed.doses[0] && (
                            <span
                              className={`font-mono-tabular text-xs shrink-0 ${
                                resolvedMed.doses[0].wasShifted ? 'text-[var(--dr-aqua)]' : 'text-zinc-400'
                              }`}
                              title={
                                resolvedMed.doses[0].wasShifted
                                  ? `الموعد الأصلي: ${formatTime24To12h(resolvedMed.doses[0].originalTime24, language)}`
                                  : undefined
                              }
                            >
                              · {formatTime24To12h(resolvedMed.doses[0].effectiveTime24, language)}
                              {resolvedMed.doses[0].wasShifted ? ' (صيام)' : ''}
                            </span>
                          )}
                          {daysLabel && (
                            <span className="text-xs text-zinc-500 shrink-0">
                              ({daysLabel})
                            </span>
                          )}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleMedication(med.id)}
                            aria-pressed={takenToday}
                            className={`min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-xl border text-xs font-bold flex items-center gap-1 transition-[transform,background-color,border-color,color] active:scale-95 cursor-pointer select-none ${
                              takenToday
                                ? 'border-[var(--dr-success)] bg-[var(--dr-success)] text-black'
                                : 'border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)] hover:text-black'
                            }`}
                          >
                            {takenToday ? (
                              <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                            ) : (
                              <Circle strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                            )}
                            <span>
                              {takenToday
                                ? 'تم'
                                : doseTimes.length > 1 && takenDoses.length > 0
                                  ? `${takenDoses.length}/${doseTimes.length}`
                                  : 'تم اليوم'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (editingMedId === med.id) {
                                setEditingMedId(null);
                                return;
                              }
                              setEditingMedId(med.id);
                              setEditMedName(med.name);
                              const firstT = doseTimes[0] || '08:00';
                              applyTime24To12hPicker(
                                firstT,
                                setEditMedHour12,
                                setEditMedMinute,
                                setEditMedPeriod
                              );
                              setEditMedTimes24(doseTimes);
                              setEditMedDaysOfWeek(med.daysOfWeek ?? []);
                              setEditMedFastingPolicy(med.fastingPolicy ?? 'auto-nearest');
                              setShowEditMedAdvanced(false);
                              setEditMedNote(med.doseNote ?? '');
                              setEditMedCourseEnd(med.courseEndDate ?? '');
                              setEditMedRemainingDoses(
                                typeof med.remainingDoses === 'number' && med.remainingDoses >= 0
                                  ? String(med.remainingDoses)
                                  : ''
                              );
                              setEditMedRefillAlertDays(med.refillAlertDays ?? 3);
                            }}
                            className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-xl flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                              editingMedId === med.id
                                ? 'text-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15'
                                : 'text-zinc-500 hover:text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/10'
                            }`}
                            title={`تعديل ${med.name}`}
                            aria-label={`تعديل ${med.name}`}
                          >
                            <Pencil strokeWidth={1.75} className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDeleteMed(med);
                              setDeleteMedStep(1);
                              setDeleteMedConfirmed(false);
                            }}
                            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-xl text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                            title={`حذف ${med.name}`}
                            aria-label={`حذف ${med.name}`}
                          >
                            <Trash2 strokeWidth={1.75} className="w-4 h-4" />
                          </button>
                        </div>
                          </>
                        )}
                      </SwipeTakeRow>

<MedicationEditForm
  language={language}
  onUpdateMedication={onUpdateMedication}
  onToggleMedication={onToggleMedication}
  onOpenAssistantWithPrompt={onOpenAssistantWithPrompt}
  todayCairoIso={todayCairoIso}
  editingMedId={editingMedId}
  setEditingMedId={setEditingMedId}
  editMedName={editMedName}
  setEditMedName={setEditMedName}
  editMedHour12={editMedHour12}
  setEditMedHour12={setEditMedHour12}
  editMedMinute={editMedMinute}
  setEditMedMinute={setEditMedMinute}
  editMedPeriod={editMedPeriod}
  setEditMedPeriod={setEditMedPeriod}
  editMedTimes24={editMedTimes24}
  setEditMedTimes24={setEditMedTimes24}
  editMedDaysOfWeek={editMedDaysOfWeek}
  setEditMedDaysOfWeek={setEditMedDaysOfWeek}
  editMedFastingPolicy={editMedFastingPolicy}
  setEditMedFastingPolicy={setEditMedFastingPolicy}
  editMedNote={editMedNote}
  setEditMedNote={setEditMedNote}
  editMedRemainingDoses={editMedRemainingDoses}
  setEditMedRemainingDoses={setEditMedRemainingDoses}
  editMedRefillAlertDays={editMedRefillAlertDays}
  applyTime24To12hPicker={applyTime24To12hPicker}
  medLockedIntervals={medLockedIntervals}
  editMedLockedConflict={editMedLockedConflict}
  med={med}
  doseTimes={doseTimes}
  resolvedMed={resolvedMed}
  takenDoses={takenDoses}
/>
<MedicationItemFooter
  onToggleMedicationDate={onToggleMedicationDate}
  onRefillMedication={onRefillMedication}
  todayCairoIso={todayCairoIso}
  editingStockMedId={editingStockMedId}
  setEditingStockMedId={setEditingStockMedId}
  editStockDosesInput={editStockDosesInput}
  setEditStockDosesInput={setEditStockDosesInput}
  editStockAlertDays={editStockAlertDays}
  setEditStockAlertDays={setEditStockAlertDays}
  last7CairoDays={last7CairoDays}
  med={med}
  doseTimes={doseTimes}
  takenToday={takenToday}
/>
</div>
);
})}
    </>
  );
});
