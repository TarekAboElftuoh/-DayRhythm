import React from 'react';
import { Compass, MapPin, VolumeX } from 'lucide-react';
import type { LifeProfile } from '../../types/dayrhythm';
import type { SanctuarySilenceMode } from '../../services/cloudStateService';
import type { NumericProfileKey } from './types';
import { NumberScrub } from '../ui/scrub/NumberScrub';
import { haptic } from '../../services/hapticBridge';
import { PrayerDurationControls } from './PrayerDurationControls';

export const PrayerSettingsSection: React.FC<{
  draft: LifeProfile;
  rawInputs: Partial<Record<NumericProfileKey, string>>;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  handleNumericChange: (key: NumericProfileKey, raw: string) => void;
  handleNumericBlur: (key: NumericProfileKey) => void;
  isMobile: boolean;
  includePrayerAnchors: boolean;
  onToggleIncludePrayerAnchors?: () => void;
  adhanOverrideSilent: boolean;
  onToggleAdhanOverrideSilent?: () => void;
  isFridayMode: boolean;
  onToggleFridayMode?: (v: boolean) => void;
  includeBiweeklyPcCleanup: boolean;
  onToggleBiweeklyPcCleanup?: (v: boolean) => void;
  onDetectGpsLocation: () => Promise<void>;
  isDetectingGps: boolean;
}> = ({
  draft,
  updateDraft,
  handleNumericChange,
  isMobile,
  includePrayerAnchors,
  onToggleIncludePrayerAnchors,
  adhanOverrideSilent,
  onToggleAdhanOverrideSilent,
  isFridayMode,
  onToggleFridayMode,
  includeBiweeklyPcCleanup,
  onToggleBiweeklyPcCleanup,
  onDetectGpsLocation,
  isDetectingGps,
}) => (
  <section className="rounded-2xl border border-white/[0.07] bg-black p-4 space-y-3.5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-bold text-white flex items-center gap-2">
        <VolumeX strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
        <span>إعدادات الصلاة</span>
      </h3>
      <span className="text-xs text-zinc-400">المراسي، الكتم، الجمعة، وحساب المواقيت</span>
    </div>

    <div className="flex flex-wrap items-center gap-2">
      {onToggleIncludePrayerAnchors && (
        <button
          type="button"
          onClick={onToggleIncludePrayerAnchors}
          className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
            includePrayerAnchors ? 'border-[var(--dr-aqua)] bg-[#7FFFD4]/15 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400 hover:text-white'
          }`}
        >
          🕌 مراسي الصلاة (-3 د)
        </button>
      )}
      {onToggleAdhanOverrideSilent && (
        <button
          type="button"
          aria-pressed={adhanOverrideSilent}
          onClick={() => onToggleAdhanOverrideSilent()}
          className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
            adhanOverrideSilent ? 'border-[var(--dr-aqua)] bg-[#7FFFD4]/15 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400 hover:text-white'
          }`}
        >
          🔊 نداء الأذان · {adhanOverrideSilent ? 'مفعّل' : 'صامت'}
        </button>
      )}
      {onToggleFridayMode && (
        <button
          type="button"
          onClick={() => onToggleFridayMode(!isFridayMode)}
          className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
            isFridayMode ? 'border-[var(--dr-aqua)] bg-[#7FFFD4]/15 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400 hover:text-white'
          }`}
        >
          🕌 طقوس الجمعة
        </button>
      )}
      {!isMobile && isFridayMode && onToggleBiweeklyPcCleanup && (
        <button
          type="button"
          onClick={() => onToggleBiweeklyPcCleanup(!includeBiweeklyPcCleanup)}
          className={`px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer ${
            includeBiweeklyPcCleanup ? 'border-indigo-400/50 bg-indigo-400/15 text-indigo-200' : 'border-white/10 text-zinc-400'
          }`}
          title="تذكير دوري بصيانة ونظافة جهاز الكمبيوتر"
        >
          💻 صيانة الكمبيوتر (كل جمعتين)
        </button>
      )}
    </div>

    <div className="space-y-1 text-xs">
      <span className="text-zinc-400 block">تنبيه قبل الأذان (د)</span>
      <NumberScrub label="adhanLeadMinutes" value={draft.adhanLeadMinutes} min={0} max={30} step={1} unit="د" onChange={(n) => { haptic('tick'); handleNumericChange('adhanLeadMinutes', String(n)); }} />
    </div>

    <PrayerDurationControls draft={draft} updateDraft={updateDraft} />

    <div className="space-y-2 pt-1">
      <span className="text-xs text-zinc-400 block">سلوك التنبيهات أثناء صمت الصلاة والنوم:</span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        {(
          [
            { id: 'silent_inbox' as SanctuarySilenceMode, title: 'كتم الصوت + حفظ في الصامت', desc: 'حفظ التنبيه في صندوق الصامت فقط بدون إزعاج' },
            { id: 'silent_notif' as SanctuarySilenceMode, title: 'إشعار صامت بدون صوت', desc: 'إظهار إشعار مرئي صامت دون رنين أو اهتزاز' },
            { id: 'vibrate_notif' as SanctuarySilenceMode, title: 'اهتزاز + إشعار بدون صوت', desc: 'اهتزاز خفيف وإشعار مرئي مع كتم الصوت تماماً' },
            { id: 'hide_all' as SanctuarySilenceMode, title: 'إخفاء تام', desc: 'إخفاء جميع التنبيهات كلياً طوال فترة الصمت' },
          ] as const
        ).map((opt) => {
          const active = (draft.sanctuarySilenceMode ?? 'silent_inbox') === opt.id;
          return (
            <button
              key={opt.id} type="button" aria-pressed={active}
              onClick={() => updateDraft((p) => ({ ...p, sanctuarySilenceMode: opt.id }))}
              className={`rounded-xl border p-2.5 text-end transition-colors cursor-pointer ${
                active ? 'border-[#7FFFD4]/50 bg-[#7FFFD4]/12 text-[var(--dr-aqua)]' : 'border-white/[0.08] bg-[var(--bg-card)] text-zinc-300 hover:border-white/20'
              }`}
            >
              <div className="font-semibold">{opt.title}</div>
              <div className="text-xs text-zinc-400 mt-0.5 leading-snug">{opt.desc}</div>
            </button>
          );
        })}
      </div>
    </div>

    <p className="text-xs text-zinc-500">
      يوم الجمعة تحل مدة الجمعة محل مدة الظهر تلقائياً، وفي وقت النوم يُكتم الصوت كلياً حتى الاستيقاظ مع حفظ التنبيهات الصامتة.
    </p>

    <div className="pt-3 border-t border-white/10 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-white flex items-center gap-1.5">
          <Compass strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
          <span>حساب المواقيت أوفلاين والموقع (GPS)</span>
        </span>
        <button
          type="button" onClick={() => void onDetectGpsLocation()} disabled={isDetectingGps}
          className="px-3 py-1.5 rounded-xl bg-[#7FFFD4]/15 border border-[#7FFFD4]/40 text-[var(--dr-aqua)] text-xs font-semibold hover:bg-[#7FFFD4]/25 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <MapPin strokeWidth={1.75} className="w-4 h-4" />
          <span>{isDetectingGps ? 'جارٍ الكشف...' : 'تحديث الموقع الآن'}</span>
        </button>
      </div>

      <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
        <span className="text-zinc-300">تتبّع التحرك تلقائياً عبر GPS (بدون إنترنت) لتحديث الصلاة والشروق والغروب فور تغيّر مكانك</span>
        <input
          type="checkbox" checked={draft.autoLocationSync}
          onChange={(e) => updateDraft((p) => ({ ...p, autoLocationSync: e.target.checked }))}
          className="w-4 h-4 accent-[#7FFFD4]"
        />
      </label>
    </div>
  </section>
);
