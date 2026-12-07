import React, { useRef } from 'react';
import { m, useDragControls } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { Trash2, Check, Pencil } from 'lucide-react';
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

                  const dose0 = doseTimes.length === 1 ? resolvedMed.doses[0] : undefined;
                  const subtitle = [
                    doseTimes.length === 1 && resolvedMed.doses.length === 0 && resolvedMed.skippedCount > 0
                      ? 'متخطى (صيام)'
                      : dose0
                        ? formatTime24To12h(dose0.effectiveTime24, language)
                        : doseTimes.length > 1
                          ? `${doseTimes.length} جرعات`
                          : '',
                    dose0?.wasShifted ? 'صيام' : '',
                    daysLabel,
                  ].filter(Boolean).join(' · ');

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
                          onClick={() => onToggleMedication(med.id)}
                          aria-pressed={takenToday}
                          aria-label={takenToday ? `تم أخذ ${med.name}` : `تسجيل أخذ ${med.name}`}
                          className="min-w-[44px] min-h-[44px] -me-1 flex items-center justify-center cursor-pointer shrink-0 select-none active:scale-90 transition-transform"
                        >
                          <span
                            className={`w-7 h-7 rounded-full border flex items-center justify-center text-[10px] font-bold font-mono-tabular transition-colors ${
                              takenToday
                                ? 'bg-[var(--dr-aqua)] border-[var(--dr-aqua)] text-black'
                                : 'border-white/20 [html.theme-sun_&]:border-black/20 text-[var(--dr-aqua)] hover:border-[var(--dr-aqua)]'
                            }`}
                          >
                            {takenToday ? (
                              <Check strokeWidth={2.5} className="w-4 h-4" />
                            ) : doseTimes.length > 1 && takenDoses.length > 0 ? (
                              `${takenDoses.length}/${doseTimes.length}`
                            ) : null}
                          </span>
                        </button>
                        <button
                          type="button"
                          onPointerDown={startDrag}
                          onClick={guardTap(() => onToggleMedication(med.id))}
                          className="flex flex-col items-start gap-0.5 cursor-pointer text-start min-w-0 flex-1 py-1"
                          title={med.doseNote || undefined}
                        >
                          <span className={`text-sm font-semibold break-words leading-snug ${takenToday ? 'text-zinc-400 line-through decoration-white/20' : 'text-zinc-100'}`}>
                            {med.name}
                          </span>
                          {subtitle && (
                            <span className="font-mono-tabular tabular-nums text-xs text-zinc-500 leading-none">
                              {subtitle}
                            </span>
                          )}
                        </button>
                        <div className="flex items-center shrink-0">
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
                            className={`min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-full flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                              editingMedId === med.id
                                ? 'text-[var(--dr-aqua)]'
                                : 'text-zinc-600 hover:text-[var(--dr-aqua)]'
                            }`}
                            title={`تعديل ${med.name}`}
                            aria-label={`تعديل ${med.name}`}
                          >
                            <Pencil strokeWidth={1.5} className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDeleteMed(med);
                              setDeleteMedStep(1);
                              setDeleteMedConfirmed(false);
                            }}
                            className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-full text-zinc-600 hover:text-rose-400 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                            title={`حذف ${med.name}`}
                            aria-label={`حذف ${med.name}`}
                          >
                            <Trash2 strokeWidth={1.5} className="w-4 h-4" />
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
