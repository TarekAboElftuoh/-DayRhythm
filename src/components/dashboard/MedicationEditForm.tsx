import React, { useEffect, useState } from 'react';
import { BedDouble, FileText, Minus, Moon, Pill, Plus, Sunrise, Utensils, X } from 'lucide-react';
import type { AppLanguage, MedicationActionProposal, MedicationFastingPolicy, MedicationItem } from '../../types/dayrhythm';
import { resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { findLockedAt, minToT24, resolveDragTarget, resolveRelease, t24ToMin, type MedLockedInterval } from './medLockedAnchors';
import { MedicationEditAdvanced } from './MedicationEditAdvanced';
import { DayPaintRow, FastingPolicyBar, estimateCourseEnd } from './MedicationFormControls';

const pad = (n: number) => String(n).padStart(2, '0');
const MEAL_PRESETS = [
  { id: 'breakfast', Icon: Sunrise, labelAr: 'فطار', time24: '08:00' },
  { id: 'lunch', Icon: Utensils, labelAr: 'غداء', time24: '14:00' },
  { id: 'dinner', Icon: Moon, labelAr: 'عشاء', time24: '20:00' },
  { id: 'sleep', Icon: BedDouble, labelAr: 'نوم', time24: '22:30' },
] as const;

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
  language, onUpdateMedication, onToggleMedication, onOpenAssistantWithPrompt, todayCairoIso,
  editingMedId, setEditingMedId, editMedName, setEditMedName, editMedHour12, setEditMedHour12,
  editMedMinute, setEditMedMinute, editMedPeriod, setEditMedPeriod, editMedTimes24, setEditMedTimes24,
  editMedDaysOfWeek, setEditMedDaysOfWeek, editMedFastingPolicy, setEditMedFastingPolicy,
  editMedNote, setEditMedNote, editMedRemainingDoses, setEditMedRemainingDoses, editMedRefillAlertDays,
  applyTime24To12hPicker, medLockedIntervals, editMedLockedConflict, med, doseTimes, resolvedMed, takenDoses,
}) => {
  const [noteOpen, setNoteOpen] = useState(false);
  const showNote = noteOpen || editMedNote.trim().length > 0;
  const h24 = (editMedHour12 % 12) + (editMedPeriod === 'PM' ? 12 : 0);
  const mm = Math.max(0, Math.min(59, Math.round(Number(editMedMinute) || 0)));
  const curMin = h24 * 60 + mm;
  const current = `${pad(h24)}:${pad(mm)}`;
  const sliderVal = Math.min(1435, Math.round(curMin / 5) * 5);
  const setTime = (t24: string) => applyTime24To12hPicker(t24, setEditMedHour12, setEditMedMinute, setEditMedPeriod);
  const pillTime = (t24: string) => { const m = t24ToMin(t24); return m === null ? t24 : minToT24(resolveRelease(m, medLockedIntervals)); };

  useEffect(() => {
    if (findLockedAt(curMin, medLockedIntervals)) setTime(minToT24(resolveRelease(curMin, medLockedIntervals)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curMin, medLockedIntervals]);

  const plannedDoses = editMedTimes24.length > 0 ? editMedTimes24.length : 1;
  const courseEnd = estimateCourseEnd(editMedRemainingDoses, plannedDoses, editMedDaysOfWeek, todayCairoIso);
  const stockNum = editMedRemainingDoses.trim() === '' ? null : Math.max(0, Math.min(500, Math.round(Number(editMedRemainingDoses) || 0)));

  if (editingMedId !== med.id) return null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!editMedName.trim() || editMedLockedConflict) return;
        const finalTimes = editMedTimes24.length > 0 ? editMedTimes24 : [current];
        const parsedRem = editMedRemainingDoses.trim() ? Math.max(0, Math.min(500, Math.round(Number(editMedRemainingDoses)))) : -1;
        onUpdateMedication?.({
          operation: 'update', medicationId: med.id, name: editMedName.trim(),
          time24: finalTimes[0], times24: finalTimes, daysOfWeek: editMedDaysOfWeek,
          fastingPolicy: editMedFastingPolicy, doseNote: editMedNote.trim(),
          courseEndDate: estimateCourseEnd(editMedRemainingDoses, finalTimes.length, editMedDaysOfWeek, todayCairoIso),
          remainingDoses: Number.isFinite(parsedRem) ? parsedRem : -1, refillAlertDays: editMedRefillAlertDays,
        });
        setEditingMedId(null);
      }}
      className="mt-2.5 rounded-xl border border-[#7FFFD4]/30 [html.theme-sun_&]:border-[#0a7a61]/30 bg-[#000000] [html.theme-sun_&]:bg-white p-3 space-y-3 text-xs"
    >
      <div className="flex items-center gap-1.5">
        <input
          type="text" value={editMedName} onChange={(e) => setEditMedName(e.target.value)}
          placeholder="اسم العلاج أو المكمل"
          className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] px-3 text-white [html.theme-sun_&]:text-black placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-[#7FFFD4]/40 focus:border-[#7FFFD4]/60 [html.theme-sun_&]:focus:ring-[#0a7a61]/40 [html.theme-sun_&]:focus:border-[#0a7a61]/60"
        />
        <button
          type="button" onClick={() => setNoteOpen((v) => !v)} aria-expanded={showNote} aria-label="ملاحظة" title="ملاحظة"
          className={`shrink-0 min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
            showNote ? 'border-[#7FFFD4]/60 bg-[#7FFFD4]/15 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/60 [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a7a61]'
              : 'border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] text-zinc-400 hover:text-white [html.theme-sun_&]:hover:text-black'
          }`}
        ><FileText strokeWidth={1.75} className="w-4 h-4" /></button>
      </div>
      {showNote && (
        <input
          type="text" value={editMedNote} onChange={(e) => setEditMedNote(e.target.value)}
          placeholder="ملاحظة (مثال: مع وجبة)"
          className="w-full min-h-[40px] rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] px-3 text-white [html.theme-sun_&]:text-black placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-[#7FFFD4]/40 focus:border-[#7FFFD4]/60"
        />
      )}

      <div className="space-y-2">
        <div className="grid grid-cols-4 gap-1.5">
          {MEAL_PRESETS.map(({ id, Icon, labelAr, time24 }) => {
            const t = pillTime(time24);
            const on = editMedTimes24.includes(t);
            return (
              <button
                key={id} type="button" aria-pressed={on}
                onClick={() => {
                  haptic('tick');
                  if (on) setEditMedTimes24((prev) => prev.filter((x) => x !== t));
                  else { setTime(t); setEditMedTimes24((prev) => (prev.includes(t) ? prev : [...prev, t].slice(0, 6))); }
                }}
                className={`min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                  on ? 'border-[#7FFFD4] bg-[#7FFFD4]/15 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61] [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a7a61]'
                    : 'border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] text-zinc-300 [html.theme-sun_&]:text-zinc-700 hover:border-white/20 [html.theme-sun_&]:hover:border-black/20'
                }`}
              ><Icon strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" /><span>{labelAr}</span></button>
            );
          })}
        </div>
        <div className="flex items-center gap-2.5">
          <ScrubTrack
            value={sliderVal} min={0} max={1435} step={5} span={1440}
            resolve={(prev, next) => resolveDragTarget(prev, next, medLockedIntervals)}
            onChange={(v) => { haptic('tick'); setTime(minToT24(v)); }}
            onRelease={(v) => {
              const t = minToT24(resolveRelease(v, medLockedIntervals));
              haptic('click'); setTime(t);
              setEditMedTimes24((prev) => (prev.includes(t) ? prev : [...prev, t].slice(0, 6)));
            }}
            className="relative h-7 flex-1 cursor-pointer overflow-hidden rounded-full border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.04]"
            aria-label="اختيار الميعاد" aria-valuetext={formatTime24To12h(current, language)}
          >
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 bg-[#7FFFD4]/20 [html.theme-sun_&]:bg-[#0a7a61]/20" style={{ width: `${(sliderVal / 1440) * 100}%` }} />
            <span aria-hidden className="pointer-events-none absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#7FFFD4] [html.theme-sun_&]:bg-[#0a7a61]" style={{ left: `${(sliderVal / 1440) * 100}%` }} />
          </ScrubTrack>
          <span className="font-mono-tabular text-xs font-semibold text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61] shrink-0 w-[4.5rem] text-start">
            {formatTime24To12h(current, language)}
          </span>
        </div>
        {editMedTimes24.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {editMedTimes24.map((t24) => (
              <span key={t24} className="inline-flex items-center gap-1 rounded-lg border border-[#7FFFD4]/35 bg-[#7FFFD4]/10 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/35 [html.theme-sun_&]:bg-[#0a7a61]/10 [html.theme-sun_&]:text-[#0a7a61] px-2 py-0.5 text-xs font-mono-tabular">
                {formatTime24To12h(t24, language)}
                <button type="button" onClick={() => { haptic('tick'); setEditMedTimes24((prev) => prev.filter((x) => x !== t24)); }} className="opacity-70 hover:opacity-100 cursor-pointer" aria-label="إزالة الجرعة">
                  <X strokeWidth={2} className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] px-2.5 py-1">
          <div className="flex items-center gap-1.5 text-zinc-300 [html.theme-sun_&]:text-zinc-700">
            <Pill strokeWidth={1.75} className="w-3.5 h-3.5 text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61]" />
            <span>مخزون</span>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="إنقاص المخزون" onClick={() => { haptic('tick'); setEditMedRemainingDoses(String(Math.max(0, (stockNum ?? 1) - 1))); }} className="min-h-[36px] min-w-[36px] rounded-lg border border-white/10 [html.theme-sun_&]:border-black/10 flex items-center justify-center text-zinc-400 hover:text-white [html.theme-sun_&]:hover:text-black cursor-pointer"><Minus strokeWidth={1.75} className="w-3.5 h-3.5" /></button>
            <span className="min-w-[3.25rem] text-center font-mono-tabular font-semibold text-white [html.theme-sun_&]:text-black">{stockNum === null ? '—' : `${stockNum} جرعة`}</span>
            <button type="button" aria-label="زيادة المخزون" onClick={() => { haptic('tick'); setEditMedRemainingDoses(String(Math.min(500, (stockNum ?? 0) + 1))); }} className="min-h-[36px] min-w-[36px] rounded-lg border border-white/10 [html.theme-sun_&]:border-black/10 flex items-center justify-center text-zinc-400 hover:text-white [html.theme-sun_&]:hover:text-black cursor-pointer"><Plus strokeWidth={1.75} className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => { haptic('click'); setEditMedRemainingDoses(String(Math.min(500, (stockNum ?? 0) + 30))); }} className="min-h-[36px] px-2.5 rounded-lg border border-white/10 [html.theme-sun_&]:border-black/10 font-mono-tabular font-semibold text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61] hover:border-[#7FFFD4]/50 cursor-pointer">+30</button>
          </div>
        </div>
        {courseEnd && <p className="text-center text-[11px] font-mono-tabular text-zinc-500">ينتهي تقريباً {courseEnd}</p>}
      </div>

      <DayPaintRow days={editMedDaysOfWeek} setDays={setEditMedDaysOfWeek} />
      <FastingPolicyBar value={editMedFastingPolicy} onChange={setEditMedFastingPolicy} />

      <MedicationEditAdvanced
        language={language} onToggleMedication={onToggleMedication} onOpenAssistantWithPrompt={onOpenAssistantWithPrompt}
        setEditingMedId={setEditingMedId} editMedName={editMedName} editMedLockedConflict={editMedLockedConflict}
        med={med} doseTimes={doseTimes} resolvedMed={resolvedMed} takenDoses={takenDoses}
      />
    </form>
  );
};
