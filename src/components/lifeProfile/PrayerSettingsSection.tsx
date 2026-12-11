import React from 'react';
import { VolumeX } from 'lucide-react';
import type { LifeProfile } from '../../types/dayrhythm';
import type { SanctuarySilenceMode } from '../../services/cloudStateService';
import { NumberScrub } from '../ui/scrub/NumberScrub';
import { haptic } from '../../services/hapticBridge';
import { PrayerDurationControls } from './PrayerDurationControls';
import { SettingsCard } from './SettingsCard';
import { GlassSwitch } from '../ui/GlassSwitch';

const SILENCE_OPTIONS: ReadonlyArray<{ id: SanctuarySilenceMode; title: string; desc: string }> = [
  { id: 'silent_inbox', title: 'كتم الصوت + حفظ في الصامت', desc: 'حفظ التنبيه في صندوق الصامت فقط بدون إزعاج' },
  { id: 'silent_notif', title: 'إشعار صامت بدون صوت', desc: 'إظهار إشعار مرئي صامت دون رنين أو اهتزاز' },
  { id: 'vibrate_notif', title: 'اهتزاز + إشعار بدون صوت', desc: 'اهتزاز خفيف وإشعار مرئي مع كتم الصوت تماماً' },
  { id: 'hide_all', title: 'إخفاء تام', desc: 'إخفاء جميع التنبيهات كلياً طوال فترة الصمت' },
];

export const PrayerSettingsSection: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  includePrayerAnchors: boolean;
  onToggleIncludePrayerAnchors?: () => void;
  adhanOverrideSilent: boolean;
  onToggleAdhanOverrideSilent?: () => void;
}> = ({
  draft,
  updateDraft,
  includePrayerAnchors,
  onToggleIncludePrayerAnchors,
  adhanOverrideSilent,
  onToggleAdhanOverrideSilent,
}) => (
  <SettingsCard title="الصلاة" Icon={VolumeX}>
    <div className="flex flex-wrap items-center gap-2">
      {onToggleIncludePrayerAnchors && (
        <div className="flex min-h-[44px] items-center gap-2">
          <span id="include-prayer-anchors-label" className="text-xs text-zinc-300">تنبيه الأذان</span>
          <GlassSwitch ariaLabelledBy="include-prayer-anchors-label" checked={includePrayerAnchors} onChange={onToggleIncludePrayerAnchors} />
        </div>
      )}
      {onToggleAdhanOverrideSilent && (
        <div className="flex min-h-[44px] items-center gap-2">
          <span id="adhan-override-silent-label" className="text-xs text-zinc-300">نداء الأذان</span>
          <GlassSwitch ariaLabelledBy="adhan-override-silent-label" checked={adhanOverrideSilent} onChange={onToggleAdhanOverrideSilent} />
        </div>
      )}
    </div>

    <div className="space-y-1">
      <span className="text-zinc-400 block">تنبيه قبل الأذان (د)</span>
      <NumberScrub label="تنبيه قبل الأذان" value={draft.adhanLeadMinutes} min={0} max={30} step={1} unit="د" onChange={(n) => { haptic('tick'); updateDraft((p) => ({ ...p, adhanLeadMinutes: n })); }} />
    </div>

    <PrayerDurationControls draft={draft} updateDraft={updateDraft} />

    <div className="space-y-2 pt-1">
      <span className="text-zinc-400 block">سلوك التنبيهات أثناء صمت الصلاة والنوم:</span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {SILENCE_OPTIONS.map((opt) => {
          const active = (draft.sanctuarySilenceMode ?? 'silent_inbox') === opt.id;
          return (
            <button
              key={opt.id} type="button" aria-pressed={active}
              onClick={() => updateDraft((p) => ({ ...p, sanctuarySilenceMode: opt.id }))}
              className={`glass-card rounded-xl border p-2.5 text-end transition-colors cursor-pointer ${
                active ? 'border-[var(--dr-aqua)]/50 text-[var(--dr-aqua)]' : 'text-zinc-300 hover:border-white/20'
              }`}
            >
              <div className="font-semibold">{opt.title}</div>
              <div className="text-xs text-zinc-400 mt-0.5 leading-snug">{opt.desc}</div>
            </button>
          );
        })}
      </div>
    </div>

    <p className="text-zinc-500">
      يوم الجمعة تحل مدة الجمعة محل مدة الظهر تلقائياً، وفي وقت النوم يُكتم الصوت كلياً حتى الاستيقاظ مع حفظ التنبيهات الصامتة.
    </p>
  </SettingsCard>
);
