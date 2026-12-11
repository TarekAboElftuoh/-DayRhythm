import React from 'react';
import { Moon } from 'lucide-react';
import type { DailyRhythmPlan, LifeProfile } from '../../types/dayrhythm';
import type { WorkDayNapPolicy } from '../../types/rhythm/profile';
import { ARABIC_WEEKDAYS, formatDurationAr } from '../../engines/lifeRhythmEngine';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { SEASONAL_SLEEP_CONSTANTS, fastingWakeLeadMin } from '../../engines/rhythm/seasonalSleep';
import { NumberScrub } from '../ui/scrub/NumberScrub';
import { haptic } from '../../services/hapticBridge';
import { SettingsCard } from './SettingsCard';
import { SLEEP_HOURS_MAX, SLEEP_HOURS_MIN, applySleepHours, sleepHoursOf } from './draftState';

const NAP_POLICIES: Array<{ id: WorkDayNapPolicy; label: string }> = [
  { id: 'nap_25', label: '25 د' },
  { id: 'skip', label: 'إلغاء' },
  { id: 'after_work', label: 'بعد العمل' },
];

export const SleepFastingSection: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  previewPlan: DailyRhythmPlan;
}> = ({ draft, updateDraft, previewPlan }) => {
  const toggleFastingDay = (dayId: number) =>
    updateDraft((prev) => ({
      ...prev,
      fastingDays: prev.fastingDays.includes(dayId)
        ? prev.fastingDays.filter((d) => d !== dayId)
        : [...prev.fastingDays, dayId],
    }));

  const sleepMode = previewPlan.sleepMode ?? previewPlan.seasonalSleep?.mode ?? 'long_night';
  const modeLabel =
    sleepMode === 'short_night' ? 'ليل قصير' : sleepMode === 'medium_night' ? 'ليل متوسط + قيلولة' : 'ليل طويل';
  const napStart = previewPlan.qailulahStartMin ?? null;
  const napDuration = previewPlan.qailulahDurationMin ?? 0;

  return (
    <SettingsCard title="النوم والصيام" Icon={Moon}>
      <div className="space-y-1.5">
        <span className="text-zinc-400 block">أيام الصيام الأسبوعية (يتكيّف الماء والسحور تلقائياً):</span>
        <div className="grid grid-cols-7 gap-1.5">
          {ARABIC_WEEKDAYS.map((day) => {
            const active = draft.fastingDays.includes(day.id);
            return (
              <button
                key={day.id} type="button" aria-pressed={active} onClick={() => toggleFastingDay(day.id)}
                className={`min-h-[44px] py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                  active ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]' : 'border-white/10 bg-[var(--bg-surface)] text-zinc-400 hover:text-white'
                }`}
              >
                {day.shortAr}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <span className="text-zinc-400 block">السحور قبل أذان الفجر (10–120 د)</span>
          <NumberScrub label="السحور" value={draft.suhoorLeadMinutes} min={10} max={120} step={5} unit="د" onChange={(n) => { haptic('tick'); updateDraft((p) => ({ ...p, suhoorLeadMinutes: n })); }} />
        </div>
        <div className="space-y-1">
          <span className="text-zinc-400 block">هدف النوم الليلي (4–12 س)</span>
          <NumberScrub label="هدف النوم" value={sleepHoursOf(draft)} min={SLEEP_HOURS_MIN} max={SLEEP_HOURS_MAX} step={0.5} unit="س" onChange={(n) => { haptic('tick'); updateDraft((p) => applySleepHours(p, n)); }} />
        </div>
      </div>

      <label className="glass-card flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 cursor-pointer">
        <span className="text-zinc-200 font-semibold">منبه الاستيقاظ</span>
        <input
          type="checkbox"
          checked={draft.enableWakeAlarm !== false}
          onChange={(e) => updateDraft((p) => ({ ...p, enableWakeAlarm: e.target.checked }))}
          className="h-4 w-4 accent-[var(--dr-aqua)] cursor-pointer"
        />
      </label>

      <div className="glass-card flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-3">
        <div className="flex items-center gap-2 font-mono-tabular text-zinc-200">
          <span>{formatMinutes12h(previewPlan.bedtimeMin)} ← {formatMinutes12h(previewPlan.wakeMin)}</span>
          <span className="text-zinc-400">({formatDurationAr(previewPlan.totalSleepMin)})</span>
        </div>
        <div className="flex items-center gap-2">
          {napDuration > 0 && napStart !== null && (
            <span className="font-mono-tabular text-amber-300">قيلولة {formatMinutes12h(napStart)} ({napDuration} د)</span>
          )}
          <span className="rounded-full border border-[var(--dr-aqua)]/30 bg-[var(--dr-aqua)]/10 px-2 py-0.5 font-semibold text-[var(--dr-aqua)]">{modeLabel}</span>
        </div>
      </div>

      <details className="glass-card group rounded-xl border px-3.5 py-3">
        <summary className="cursor-pointer list-none text-zinc-400 font-semibold select-none">متقدم ▾</summary>
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-zinc-200 font-semibold">قيلولة أيام العمل</span>
            <div className="flex gap-1.5">
              {NAP_POLICIES.map(({ id, label }) => {
                const active = (draft.workDayNapPolicy ?? 'nap_25') === id;
                return (
                  <button
                    key={id} type="button" aria-pressed={active}
                    onClick={() => { haptic('tick'); updateDraft((p) => ({ ...p, workDayNapPolicy: id })); }}
                    className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      active ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]' : 'border-white/10 bg-[var(--bg-surface)] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-zinc-200 font-semibold">قيلولة السنة (20 د)</span>
            <input
              type="checkbox"
              checked={draft.sunnahNapMin === 20}
              onChange={(e) => updateDraft((p) => ({ ...p, sunnahNapMin: e.target.checked ? 20 : 0 }))}
              className="h-4 w-4 accent-[var(--dr-aqua)] cursor-pointer"
            />
          </label>
        </div>
      </details>

      <p className="text-zinc-400 leading-relaxed">
        الاستيقاظ تلقائياً قبل الفجر بـ {SEASONAL_SLEEP_CONSTANTS.NORMAL_WAKE_BEFORE_FAJR_MIN} د (وبـ {fastingWakeLeadMin(draft.suhoorLeadMinutes)} د في أيام الصيام للسحور). النوم بعد العشاء بـ 30 د، ومع قصر الليل تُضاف قيلولة تعويضية تلقائياً.
      </p>
    </SettingsCard>
  );
};
