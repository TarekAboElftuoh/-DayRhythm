import React, { useEffect, useState } from 'react';
import { AlertCircle, BedDouble, ChevronDown, ChevronUp, FileText, Minus, Moon, Pill, Plus, Sparkles, Sunrise, Utensils, X } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';
import { GlassButton } from '../ui/GlassButton';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { MedicationAdvancedFields } from './MedicationAdvancedFields';
import { DayPaintRow, FastingPolicyBar, estimateCourseEnd } from './MedicationFormControls';
import { findLockedAt, minToT24, resolveDragTarget, resolveRelease, t24ToMin } from './medLockedAnchors';
import type { DashboardController } from './useDashboardController';

const pad = (n: number) => String(n).padStart(2, '0');
const MEAL_PRESETS = [
  { id: 'breakfast', Icon: Sunrise, labelAr: 'فطار', time24: '08:00' },
  { id: 'lunch', Icon: Utensils, labelAr: 'غداء', time24: '14:00' },
  { id: 'dinner', Icon: Moon, labelAr: 'عشاء', time24: '20:00' },
  { id: 'sleep', Icon: BedDouble, labelAr: 'نوم', time24: '22:30' },
] as const;

export const MedicationAddForm: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, onAddMedication, onOpenAssistantWithPrompt, todayCairoIso, setShowAddMedForm,
    showMedAdvanced, setShowMedAdvanced, newMedName, setNewMedName, newMedHour12, setNewMedHour12,
    newMedMinute, setNewMedMinute, newMedPeriod, setNewMedPeriod, newMedTimes24, setNewMedTimes24,
    newMedDaysOfWeek, setNewMedDaysOfWeek, newMedFastingPolicy, setNewMedFastingPolicy, newMedNote,
    setNewMedNote, newMedRemainingDoses, setNewMedRemainingDoses, setNewMedCourseEnd,
    newMedRefillAlertDays, setNewMedRefillAlertDays, applyTime24To12hPicker,
    newMedCurrentTime24, newMedConflict, newMedLockedConflict, medLockedIntervals,
  } = d;
  const [noteOpen, setNoteOpen] = useState(false);
  const showNote = noteOpen || newMedNote.trim().length > 0;
  const h24 = (newMedHour12 % 12) + (newMedPeriod === 'PM' ? 12 : 0);
  const mm = Math.max(0, Math.min(59, Math.round(Number(newMedMinute) || 0)));
  const curMin = h24 * 60 + mm;
  const current = `${pad(h24)}:${pad(mm)}`;
  const sliderVal = Math.min(1435, Math.round(curMin / 5) * 5);
  const setTime = (t24: string) => applyTime24To12hPicker(t24, setNewMedHour12, setNewMedMinute, setNewMedPeriod);
  const pillTime = (t24: string) => { const m = t24ToMin(t24); return m === null ? t24 : minToT24(resolveRelease(m, medLockedIntervals)); };

  useEffect(() => {
    if (findLockedAt(curMin, medLockedIntervals)) setTime(minToT24(resolveRelease(curMin, medLockedIntervals)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curMin, medLockedIntervals]);

  const plannedDoses = newMedTimes24.length > 0 ? newMedTimes24.length : 1;
  const courseEnd = estimateCourseEnd(newMedRemainingDoses, plannedDoses, newMedDaysOfWeek, todayCairoIso);
  const stockNum = newMedRemainingDoses.trim() === '' ? null : Math.max(0, Math.min(500, Math.round(Number(newMedRemainingDoses) || 0)));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!newMedName.trim() || newMedLockedConflict) return;
        const finalTimes = newMedTimes24.length > 0 ? newMedTimes24 : [newMedCurrentTime24];
        const parsedRem = newMedRemainingDoses.trim() ? Math.max(0, Math.min(500, Math.round(Number(newMedRemainingDoses)))) : -1;
        onAddMedication({
          name: newMedName.trim(), time24: finalTimes[0], times24: finalTimes, daysOfWeek: newMedDaysOfWeek,
          fastingPolicy: newMedFastingPolicy, doseNote: newMedNote.trim(),
          courseEndDate: estimateCourseEnd(newMedRemainingDoses, finalTimes.length, newMedDaysOfWeek, todayCairoIso),
          remainingDoses: Number.isFinite(parsedRem) ? parsedRem : -1,
          totalDoses: Number.isFinite(parsedRem) ? parsedRem : -1,
          refillAlertDays: newMedRefillAlertDays,
        });
        setNewMedName(''); setNewMedNote(''); setNewMedTimes24([]); setNewMedDaysOfWeek([]);
        setNewMedFastingPolicy('auto-nearest'); setNewMedCourseEnd(''); setNewMedRemainingDoses('');
        setNewMedRefillAlertDays(3); setNoteOpen(false); setShowMedAdvanced(false); setShowAddMedForm(false);
      }}
      className="rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#000000] [html.theme-sun_&]:bg-white p-3 space-y-3 text-xs"
    >
      <div className="flex items-center gap-1.5">
        <input type="text" value={newMedName} onChange={(e) => setNewMedName(e.target.value)} placeholder="اسم العلاج أو المكمل"
          className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] px-3 text-white [html.theme-sun_&]:text-black placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-[#7FFFD4]/40 focus:border-[#7FFFD4]/60 [html.theme-sun_&]:focus:ring-[#0a7a61]/40 [html.theme-sun_&]:focus:border-[#0a7a61]/60" />
        <GlassButton variant={showNote ? 'pill-active' : 'pill'} size="icon" onClick={() => setNoteOpen((v) => !v)} aria-expanded={showNote} aria-label="ملاحظة" title="ملاحظة" className="shrink-0"><FileText strokeWidth={1.75} className="w-4 h-4" /></GlassButton>
      </div>
      {showNote && (
        <input type="text" value={newMedNote} onChange={(e) => setNewMedNote(e.target.value)} placeholder="ملاحظة (مثال: مع وجبة)"
          className="w-full min-h-[40px] rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] px-3 text-white [html.theme-sun_&]:text-black placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-[#7FFFD4]/40 focus:border-[#7FFFD4]/60" />
      )}

      <div className="space-y-2">
        <div className="grid grid-cols-4 gap-1.5">
          {MEAL_PRESETS.map(({ id, Icon, labelAr, time24 }) => {
            const t = pillTime(time24);
            const on = newMedTimes24.includes(t);
            return (
              <GlassButton
                key={id} variant={on ? 'pill-active' : 'pill'} size="sm" aria-pressed={on}
                onClick={() => {
                  haptic('tick');
                  if (on) setNewMedTimes24((prev) => prev.filter((x) => x !== t));
                  else { setTime(t); setNewMedTimes24((prev) => (prev.includes(t) ? prev : [...prev, t].slice(0, 6))); }
                }}
                className="min-h-[44px] gap-1 text-xs font-medium"
              ><Icon strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" /><span>{labelAr}</span></GlassButton>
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
              setNewMedTimes24((prev) => (prev.includes(t) ? prev : [...prev, t].slice(0, 6)));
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
        {newMedTimes24.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {newMedTimes24.map((t24) => (
              <span key={t24} className="inline-flex items-center gap-1 rounded-lg border border-[#7FFFD4]/35 bg-[#7FFFD4]/10 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/35 [html.theme-sun_&]:bg-[#0a7a61]/10 [html.theme-sun_&]:text-[#0a7a61] px-2 py-0.5 text-xs font-mono-tabular">
                {formatTime24To12h(t24, language)}
                <GlassButton variant="ghost" size="icon" onClick={() => { haptic('tick'); setNewMedTimes24((prev) => prev.filter((x) => x !== t24)); }} className="!min-h-0 !min-w-0 !p-0.5 opacity-70 hover:opacity-100" aria-label="إزالة الجرعة">
                  <X strokeWidth={2} className="w-3 h-3" />
                </GlassButton>
              </span>
            ))}
          </div>
        )}
      </div>

      <div aria-hidden={!newMedConflict.hasConflict} title={newMedConflict.warnings.join('\n')}
        className={`h-6 flex items-center gap-1.5 overflow-hidden rounded-lg border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] px-2 text-[11px] text-zinc-300 [html.theme-sun_&]:text-zinc-700 transition-opacity duration-150 ${newMedConflict.hasConflict ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        <AlertCircle strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
        <span role="status" className="truncate min-w-0 flex-1">
          {newMedConflict.warnings[0] ? `تعارض: ${newMedConflict.warnings[0].replace(/^(يتعارض مع|يتداخل مع|يقع داخل)\s*/, '')}` : ''}
        </span>
        {newMedConflict.suggestedTime24 && newMedConflict.suggestedTime12Ar && (
          <GlassButton variant="ghost" size="sm" tabIndex={newMedConflict.hasConflict ? 0 : -1}
            onClick={() => { setTime(newMedConflict.suggestedTime24!); if (newMedTimes24.length > 0) setNewMedTimes24([newMedConflict.suggestedTime24!]); }}
            className="shrink-0 font-mono-tabular font-semibold !min-h-0 !py-0 !px-1.5"
          >← {newMedConflict.suggestedTime12Ar}</GlassButton>
        )}
        <GlassButton variant="ghost" size="icon" tabIndex={newMedConflict.hasConflict ? 0 : -1} aria-label="ناقش مع Gemini" title="ناقش مع Gemini"
          onClick={() => onOpenAssistantWithPrompt(`عاوز أضيف «${newMedName.trim() || 'علاج جديد'}»${newMedNote.trim() ? ` (${newMedNote.trim()})` : ''} الساعة ${formatTime24To12h(newMedCurrentTime24, 'ar')}، بس النظام نبّهني إن فيه تعارض: ${newMedConflict.warnings.join('، ')}. ناقشني واقترح أنسب ميعاد علمي متوافق مع الصلاة والنوم والصيام والتقويم، ولما أوافق احجزه في التقويم.`)}
          className="shrink-0 !min-h-0 !min-w-0 !p-0.5"
        ><Sparkles strokeWidth={1.75} className="w-3.5 h-3.5" /></GlassButton>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] px-2.5 py-1">
          <div className="flex items-center gap-1.5 text-zinc-300 [html.theme-sun_&]:text-zinc-700">
            <Pill strokeWidth={1.75} className="w-3.5 h-3.5 text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61]" />
            <span>مخزون</span>
          </div>
          <div className="flex items-center gap-1">
            <GlassButton variant="ghost" size="icon" aria-label="إنقاص المخزون" onClick={() => { haptic('tick'); setNewMedRemainingDoses(String(Math.max(0, (stockNum ?? 1) - 1))); }}><Minus strokeWidth={1.75} className="w-3.5 h-3.5" /></GlassButton>
            <span className="min-w-[3.25rem] text-center font-mono-tabular font-semibold text-white [html.theme-sun_&]:text-black">{stockNum === null ? '—' : `${stockNum} جرعة`}</span>
            <GlassButton variant="ghost" size="icon" aria-label="زيادة المخزون" onClick={() => { haptic('tick'); setNewMedRemainingDoses(String(Math.min(500, (stockNum ?? 0) + 1))); }}><Plus strokeWidth={1.75} className="w-3.5 h-3.5" /></GlassButton>
            <GlassButton variant="ghost" size="sm" onClick={() => { haptic('click'); setNewMedRemainingDoses(String(Math.min(500, (stockNum ?? 0) + 30))); }} className="font-mono-tabular font-semibold">+30</GlassButton>
          </div>
        </div>
        {courseEnd && <p className="text-center text-[11px] font-mono-tabular text-zinc-500">ينتهي تقريباً {courseEnd}</p>}
      </div>

      <DayPaintRow days={newMedDaysOfWeek} setDays={setNewMedDaysOfWeek} />
      <FastingPolicyBar value={newMedFastingPolicy} onChange={setNewMedFastingPolicy} />

      <GlassButton variant="ghost" size="sm" onClick={() => setShowMedAdvanced((v) => !v)} aria-expanded={showMedAdvanced} className="text-zinc-400">
        <span>خيارات إضافية</span>
        {showMedAdvanced ? <ChevronUp strokeWidth={1.75} className="w-3.5 h-3.5" /> : <ChevronDown strokeWidth={1.75} className="w-3.5 h-3.5" />}
      </GlassButton>
      <MedicationAdvancedFields d={d} />
    </form>
  );
};
