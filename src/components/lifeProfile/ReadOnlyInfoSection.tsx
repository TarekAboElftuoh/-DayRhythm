import React, { useState } from 'react';
import { ChevronDown, Lock } from 'lucide-react';
import type { DailyRhythmPlan, LifeProfile } from '../../types/dayrhythm';
import { formatDurationAr } from '../../engines/lifeRhythmEngine';
import { formatMinutes12h, getTimeZoneUtcOffsetHours } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';

/** Collapsed-by-default group for every non-editable, computed or system-level block in Settings. */
export const ReadOnlyInfoSection: React.FC<{
  draft: LifeProfile;
  previewPlan: DailyRhythmPlan;
  extra?: React.ReactNode;
}> = ({ draft, previewPlan, extra }) => {
  const [open, setOpen] = useState(false);

  const sleepMode = previewPlan.sleepMode ?? previewPlan.seasonalSleep?.mode ?? 'long_night';
  const modeLabel =
    sleepMode === 'short_night' ? 'ليل قصير' : sleepMode === 'medium_night' ? 'ليل متوسط + قيلولة' : 'ليل طويل';
  const napStart = previewPlan.qailulahStartMin ?? null;
  const napDuration = previewPlan.qailulahDurationMin ?? 0;
  const utcOffset = getTimeZoneUtcOffsetHours(draft.currentTimeZone);

  return (
    <section dir="rtl" className="rounded-2xl border border-white/[0.06] bg-[var(--bg-surface)] p-4 space-y-3 text-xs">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          haptic('tick');
          setOpen((v) => !v);
        }}
        className="w-full flex items-center justify-between gap-2 text-end cursor-pointer"
      >
        <span className="text-sm font-bold text-white flex items-center gap-2">
          <Lock strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
          <span>معلومات النظام والثوابت المحسوبة</span>
        </span>
        <ChevronDown strokeWidth={1.75}
          className={`w-4 h-4 text-[var(--dr-aqua)] shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="space-y-3 pt-2 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-black/30 px-3 py-2">
            <span className="text-zinc-300 font-semibold">الماء اليومي المحسوب</span>
            <span className="font-mono-tabular text-[var(--dr-aqua)]">
              العادي: {previewPlan.normalTargetCups} كوب ({previewPlan.normalTargetMl} مل) · الصيام: {previewPlan.fastingTargetCups} كوب ({previewPlan.fastingMinTargetMl} مل)
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-black/30 px-3 py-2">
            <div className="flex items-center gap-2 font-mono-tabular text-zinc-200">
              <span>{formatMinutes12h(previewPlan.bedtimeMin)} ← {formatMinutes12h(previewPlan.wakeMin)}</span>
              <span className="text-zinc-400">({formatDurationAr(previewPlan.totalSleepMin)})</span>
            </div>
            <div className="flex items-center gap-2">
              {napDuration > 0 && napStart !== null && (
                <span className="font-mono-tabular text-xs text-amber-300">قيلولة {formatMinutes12h(napStart)} ({napDuration} د)</span>
              )}
              <span className="rounded-full border border-[#7FFFD4]/30 bg-[#7FFFD4]/10 px-2 py-0.5 text-xs font-semibold text-[var(--dr-aqua)]">{modeLabel}</span>
            </div>
          </div>
          <div className="space-y-1 text-xs text-zinc-400 leading-relaxed">
            <p>الاستيقاظ تلقائياً قبل الفجر بـ 15 د (و45 د في أيام الصيام للسحور).</p>
            <p>النوم بعد العشاء بـ 30 د، ومع قصر الليل تُضاف قيلولة تعويضية بعد الظهر تلقائياً.</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-black/30 px-3 py-2">
            <span className="text-zinc-300 font-semibold">الموقع الحالي</span>
            <span className="text-zinc-200">
              <strong className="text-white">{draft.currentCityName}</strong>
              <span className="mx-2 font-mono-tabular text-xs text-zinc-400">
                {draft.currentLat.toFixed(4)}, {draft.currentLng.toFixed(4)} · {draft.currentTimeZone} (UTC{utcOffset >= 0 ? '+' : ''}{utcOffset})
              </span>
            </span>
          </div>

          {extra}
        </div>
      )}
    </section>
  );
};
