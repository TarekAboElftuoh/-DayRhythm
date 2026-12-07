import React from 'react';
import type { MedicationItem } from '../../types/dayrhythm';
import { computeMedicationDaysLeft } from '../../engines/lifeRhythmEngine';
import { isMedActiveOn, medDoseKeys, realCourseEnd, skippedDoseKeys, type MedDayContext } from '../../engines/rhythm/medDayContext';
import { isDayComplete } from '../../hooks/medications/doseMath';

export interface MedicationItemFooterProps {
  onToggleMedicationDate: (id: string, dateIso: string) => void;
  onRefillMedication: (id: string, newDoses: number, refillAlertDays?: number) => void;
  todayCairoIso: string;
  editingStockMedId: string | null;
  setEditingStockMedId: React.Dispatch<React.SetStateAction<string | null>>;
  editStockDosesInput: string;
  setEditStockDosesInput: React.Dispatch<React.SetStateAction<string>>;
  editStockAlertDays: number;
  setEditStockAlertDays: React.Dispatch<React.SetStateAction<number>>;
  last7CairoDays: Array<{ dateIso: string; weekdayNum: number; shortAr: string; isToday: boolean; ctx?: MedDayContext }>;
  med: MedicationItem;
  doseTimes: string[];
  takenToday: boolean;
}

export const MedicationItemFooter: React.FC<MedicationItemFooterProps> = ({
  onToggleMedicationDate,
  onRefillMedication,
  todayCairoIso,
  editingStockMedId,
  setEditingStockMedId,
  editStockDosesInput,
  setEditStockDosesInput,
  editStockAlertDays,
  setEditStockAlertDays,
  last7CairoDays,
  med,
  doseTimes,
  takenToday,
}) => {
  const courseEnd = realCourseEnd(med);
  const doseKeyCount = medDoseKeys(med).length;
  return (
    <>
                      {/* 7-day dot strip + quiet stock row */}
                      <div className="mt-1 flex items-center justify-between gap-2 ps-1">
                        <div className="flex items-center">
                          {last7CairoDays.map((day) => {
                            const skipped = skippedDoseKeys(med, day.ctx);
                            const scheduled = isMedActiveOn(med, day.dateIso) && skipped.length < doseKeyCount;
                            const wasTaken = isDayComplete(med, day.dateIso, skipped) || (day.isToday && takenToday);
                            if (!scheduled && !wasTaken) {
                              return (
                                <span key={day.dateIso} className="w-5 h-6 flex items-center justify-center" title={`${day.dateIso} — راحة`}>
                                  <span className="w-1 h-1 rounded-full bg-white/10 [html.theme-sun_&]:bg-black/10" />
                                </span>
                              );
                            }
                            return (
                              <button
                                key={day.dateIso}
                                type="button"
                                onClick={() => onToggleMedicationDate(med.id, day.dateIso)}
                                className="w-5 min-h-[44px] sm:min-h-[24px] flex items-center justify-center cursor-pointer"
                                title={
                                  wasTaken
                                    ? `${day.dateIso}: تم ✓`
                                    : day.isToday
                                      ? 'اليوم: لم يؤخذ بعد'
                                      : `${day.dateIso}: فائت`
                                }
                                aria-label={`${day.shortAr} ${wasTaken ? 'تم' : day.isToday ? 'لم يؤخذ بعد' : 'فائت'}`}
                              >
                                <span
                                  className={`rounded-full transition-colors ${
                                    wasTaken
                                      ? 'w-2 h-2 bg-[var(--dr-aqua)]'
                                      : day.isToday
                                        ? 'w-2 h-2 border border-amber-400/70'
                                        : 'w-2 h-2 bg-rose-400/60'
                                  }`}
                                />
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (editingStockMedId === med.id) {
                              setEditingStockMedId(null);
                            } else {
                              setEditingStockMedId(med.id);
                              setEditStockDosesInput(
                                typeof med.remainingDoses === 'number' && med.remainingDoses >= 0
                                  ? String(med.remainingDoses)
                                  : '30'
                              );
                              setEditStockAlertDays(med.refillAlertDays ?? 3);
                            }
                          }}
                          className="min-h-[44px] sm:min-h-[28px] flex items-center gap-1.5 text-xs font-mono-tabular tabular-nums text-zinc-500 hover:text-[var(--dr-aqua)] cursor-pointer min-w-0 transition-colors"
                        >
                          {typeof med.remainingDoses === 'number' && med.remainingDoses >= 0 ? (() => {
                            const daysLeft = computeMedicationDaysLeft(med.remainingDoses, doseTimes.length || 1, med.daysOfWeek);
                            const low = daysLeft <= (med.refillAlertDays ?? 3);
                            return (
                              <span className={med.remainingDoses === 0 ? 'text-rose-400' : low ? 'text-amber-300' : ''}>
                                {med.remainingDoses === 0
                                  ? 'المخزون: نفدت العبوة'
                                  : `المخزون: ${med.remainingDoses} جرعة · ~${Math.ceil(daysLeft)} ي`}
                              </span>
                            );
                          })() : <span>+ مخزون</span>}
                          {courseEnd && (
                            <span className={courseEnd < todayCairoIso ? 'text-amber-300' : ''}>
                              · {courseEnd < todayCairoIso ? `انتهى ${courseEnd}` : `حتى ${courseEnd}`}
                            </span>
                          )}
                        </button>
                      </div>


                      {editingStockMedId === med.id && (
                        <div className="mt-2 rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] p-2.5 space-y-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="text-zinc-400">المتبقي:</label>
                            <input
                              type="number"
                              min={0}
                              max={500}
                              value={editStockDosesInput}
                              onChange={(e) => setEditStockDosesInput(e.target.value)}
                              className="w-18 rounded-xl border border-white/15 bg-black px-2 py-1 text-white font-mono-tabular focus:outline-none focus:border-[var(--dr-aqua)]"
                            />
                            <span className="text-zinc-400">تنبيه:</span>
                            {[2, 3, 5].map((d) => (
                              <button
                                key={d}
                                type="button"
                                onClick={() => setEditStockAlertDays(d)}
                                className={`px-1.5 py-0.5 rounded border text-xs cursor-pointer ${
                                  editStockAlertDays === d
                                    ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/20 text-[var(--dr-aqua)] font-bold'
                                    : 'border-white/10 text-zinc-400'
                                }`}
                              >
                                {d} ي
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingStockMedId(null)}
                              className="px-2 py-0.5 text-zinc-400 hover:text-white cursor-pointer"
                            >
                              إلغاء
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const parsed = Math.max(
                                  0,
                                  Math.min(500, Math.round(Number(editStockDosesInput) || 0))
                                );
                                onRefillMedication(med.id, parsed, editStockAlertDays);
                                setEditingStockMedId(null);
                              }}
                              className="px-2.5 py-0.5 rounded-xl bg-[var(--dr-aqua)] text-black font-bold cursor-pointer"
                            >
                              حفظ ✓
                            </button>
                          </div>
                        </div>
                      )}
    </>
  );
};
