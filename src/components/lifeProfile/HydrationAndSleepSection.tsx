import React, { useState } from 'react';
import { Droplets, Lock, Moon, Unlock } from 'lucide-react';
import type { LifeProfile } from '../../types/dayrhythm';
import { ARABIC_WEEKDAYS } from '../../engines/lifeRhythmEngine';
import type { NumericProfileKey } from './types';
import { NumberScrub } from '../ui/scrub/NumberScrub';
import { haptic } from '../../services/hapticBridge';

export const HydrationAndSleepSection: React.FC<{
  draft: LifeProfile;
  rawInputs: Partial<Record<NumericProfileKey, string>>;
  setRawInputs: React.Dispatch<React.SetStateAction<Partial<Record<NumericProfileKey, string>>>>;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  handleNumericChange: (key: NumericProfileKey, raw: string) => void;
  handleNumericBlur: (key: NumericProfileKey) => void;
  onSaveProfile: (next: LifeProfile) => void;
}> = ({
  draft,
  setRawInputs,
  updateDraft,
  handleNumericChange,
  onSaveProfile,
}) => {
  const [unlockHeight, setUnlockHeight] = useState(false);

  const toggleFastingDay = (dayId: number) => {
    updateDraft((prev) => {
      const exists = prev.fastingDays.includes(dayId);
      return {
        ...prev,
        fastingDays: exists ? prev.fastingDays.filter((d) => d !== dayId) : [...prev.fastingDays, dayId],
      };
    });
  };

  const targetHours = Math.min(10, Math.max(5, Math.round((draft.sleepTargetMinutes / 60) * 2) / 2));

  const stepTargetHours = (deltaHours: number) => {
    const nextHours = Math.min(10, Math.max(5, Math.round((targetHours + deltaHours) * 2) / 2));
    const nextMinutes = Math.round(nextHours * 60);
    setRawInputs((prev) => {
      const copy = { ...prev };
      delete copy.sleepTargetMinutes;
      return copy;
    });
    const nextProfile: LifeProfile = { ...draft, sleepTargetMinutes: nextMinutes };
    updateDraft(() => nextProfile);
    onSaveProfile(nextProfile);
  };

  return (
    <>
      <section className="rounded-2xl border border-white/[0.07] bg-black p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Droplets strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
            <span>القياسات ومعادلة الماء العلمية</span>
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <label className="space-y-1">
            <span className="text-[var(--dr-aqua)] font-semibold flex items-center justify-between">
              <span>الوزن (كجم)</span>
              <span className="text-xs text-zinc-400 font-normal">متغيّر · يدوي أو شات</span>
            </span>
            <NumberScrub label="الوزن" value={draft.weightKg} min={40} max={200} step={0.5} onChange={(n) => { haptic('tick'); handleNumericChange('weightKg', String(n)); }} />
          </label>

          <div className="space-y-1">
            <span className="text-zinc-400 flex items-center justify-between">
              <span>الطول (سم)</span>
              <button
                type="button" onClick={() => setUnlockHeight((v) => !v)}
                className="text-xs text-zinc-400 hover:text-[var(--dr-aqua)] flex items-center gap-0.5 cursor-pointer"
              >
                {unlockHeight ? <Unlock strokeWidth={1.75} className="w-4 h-4" /> : <Lock strokeWidth={1.75} className="w-4 h-4" />}
                <span>{unlockHeight ? 'قفل' : 'تعديل'}</span>
              </button>
            </span>
            <div className={unlockHeight ? '' : 'pointer-events-none opacity-40'}>
              <NumberScrub label="الطول" value={draft.heightCm} min={120} max={230} step={1} onChange={(n) => { haptic('tick'); handleNumericChange('heightCm', String(n)); }} />
            </div>
          </div>

          <label className="space-y-1">
            <span className="text-zinc-400 block">حجم الكوب (100–1000 مل)</span>
            <NumberScrub label="حجم الكوب" value={draft.cupSizeMl} min={100} max={1000} step={1} unit="مل" pxPerStep={4} onChange={(n) => { haptic('tick'); handleNumericChange('cupSizeMl', String(n)); }} />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {[177, 200, 250, 330, 500].map((presetMl) => (
              <button
                key={presetMl} type="button"
                onClick={() => {
                  setRawInputs((prev) => { const next = { ...prev }; delete next.cupSizeMl; return next; });
                  updateDraft((p) => ({ ...p, cupSizeMl: presetMl }));
                }}
                className={`px-2.5 py-1 rounded-xl border font-mono-tabular cursor-pointer ${
                  draft.cupSizeMl === presetMl ? 'border-[var(--dr-aqua)] bg-[#7FFFD4]/15 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                {presetMl} مل
              </button>
            ))}
          </div>
          <span className="text-xs text-zinc-500">يمكنك تعديل الوزن أو حجم الكوب لأي رقم عبر شات Gemini</span>
        </div>
      </section>

      <section className="rounded-2xl border border-white/[0.07] bg-black p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Moon strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
            <span>الصيام، السحور، وهدف النوم الليلي</span>
          </h3>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs text-zinc-400 block">أيام الصيام الأسبوعية (يتكيّف الماء والسحور تلقائياً):</span>
          <div className="grid grid-cols-7 gap-1.5">
            {ARABIC_WEEKDAYS.map((day) => {
              const active = draft.fastingDays.includes(day.id);
              return (
                <button
                  key={day.id} type="button" onClick={() => toggleFastingDay(day.id)}
                  className={`py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    active ? 'border-[var(--dr-aqua)] bg-[#7FFFD4]/15 text-[var(--dr-aqua)]' : 'border-white/10 bg-black/40 text-zinc-400 hover:text-white'
                  }`}
                >
                  {day.shortAr}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1.5">
            <label className="text-zinc-400 block">السحور قبل أذان الفجر (دقيقة · مرن 10–120):</label>
            <div className="flex items-center gap-1.5">
              <div className="w-24"><NumberScrub label="السحور" value={draft.suhoorLeadMinutes} min={10} max={120} step={5} unit="د" onChange={(n) => { haptic('tick'); handleNumericChange('suhoorLeadMinutes', String(n)); }} /></div>
              {[40, 50, 60].map((mins) => (
                <button
                  key={mins} type="button"
                  onClick={() => {
                    setRawInputs((prev) => { const next = { ...prev }; delete next.suhoorLeadMinutes; return next; });
                    updateDraft((p) => ({ ...p, suhoorLeadMinutes: mins }));
                  }}
                  className={`flex-1 py-2 rounded-xl border font-mono-tabular cursor-pointer ${
                    draft.suhoorLeadMinutes === mins ? 'border-[var(--dr-aqua)] bg-[#7FFFD4]/15 text-[var(--dr-aqua)] font-bold' : 'border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  {mins} د
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-zinc-400 block">هدف النوم الليلي (دقائق · مرن 240–720):</label>
            <div className="flex items-center gap-1.5">
              <div className="w-24"><NumberScrub label="هدف النوم" value={draft.sleepTargetMinutes} min={240} max={720} step={15} unit="د" onChange={(n) => { haptic('tick'); handleNumericChange('sleepTargetMinutes', String(n)); }} /></div>
              {[{ min: 420, label: '7 س' }, { min: 450, label: '7.5 س' }, { min: 480, label: '8 س' }].map((opt) => (
                <button
                  key={opt.min} type="button"
                  onClick={() => {
                    setRawInputs((prev) => { const next = { ...prev }; delete next.sleepTargetMinutes; return next; });
                    updateDraft((p) => ({ ...p, sleepTargetMinutes: opt.min }));
                  }}
                  className={`flex-1 py-2 rounded-xl border font-mono-tabular cursor-pointer ${
                    draft.sleepTargetMinutes === opt.min ? 'border-[var(--dr-aqua)] bg-[#7FFFD4]/15 text-[var(--dr-aqua)] font-bold' : 'border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="text-xs text-zinc-400">
          التكيّف مع تغيّر الفصول والنوم الليلي يعمل تلقائياً في الخلفية؛ وعند الأرق أو النوم المتأخر أخبر Gemini في الشات ليرتّب يومك أو يفرّغ وقتاً لقيلولة استثنائية.
        </p>
      </section>

      <section dir="rtl" className="rounded-2xl border border-white/[0.07] bg-black p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Moon strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
            <span>إيقاع النوم التلقائي</span>
          </h3>
          <div className="w-24"><NumberScrub label="ساعات النوم المستهدفة" value={targetHours} min={5} max={10} step={0.5} unit="س" pxPerStep={14} onChange={(n) => { haptic('tick'); stepTargetHours(n - targetHours); }} /></div>
        </div>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.05] bg-black/30 px-3 py-2.5 text-xs cursor-pointer">
          <span className="text-zinc-200 font-semibold">منبه الاستيقاظ</span>
          <input
            type="checkbox"
            checked={draft.enableWakeAlarm !== false}
            onChange={(e) => updateDraft((p) => ({ ...p, enableWakeAlarm: e.target.checked }))}
            className="h-4 w-4 accent-[#7FFFD4] cursor-pointer"
          />
        </label>
      </section>
    </>
  );
};
