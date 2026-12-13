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
  { id: 'silent_inbox', title: 'حفظ في الصامت', desc: 'كتم الصوت وحفظ التنبيه في صندوق الصامت' },
  { id: 'silent_notif', title: 'إشعار صامت', desc: 'إشعار مرئي دون صوت أو اهتزاز' },
  { id: 'vibrate_notif', title: 'اهتزاز وإشعار', desc: 'اهتزاز خفيف وإشعار مرئي دون صوت' },
  { id: 'hide_all', title: 'إخفاء تام', desc: 'إخفاء جميع التنبيهات خلال فترة الصمت' },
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
    {(onToggleIncludePrayerAnchors || onToggleAdhanOverrideSilent) && (
      <div className="space-y-2">
        {onToggleIncludePrayerAnchors && (
          <label
            htmlFor="include-prayer-anchors-switch"
            className="glass-card flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-3 text-start cursor-pointer"
          >
            <span id="include-prayer-anchors-label" className="text-xs font-semibold text-[var(--text-primary)]">
              تنبيه الأذان
            </span>
            <GlassSwitch
              id="include-prayer-anchors-switch"
              ariaLabelledBy="include-prayer-anchors-label"
              checked={includePrayerAnchors}
              onChange={onToggleIncludePrayerAnchors}
            />
          </label>
        )}
        {onToggleAdhanOverrideSilent && (
          <label
            htmlFor="adhan-override-silent-switch"
            className="glass-card flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-3 text-start cursor-pointer"
          >
            <span id="adhan-override-silent-label" className="text-xs font-semibold text-[var(--text-primary)]">
              نداء الأذان أثناء الصمت
            </span>
            <GlassSwitch
              id="adhan-override-silent-switch"
              ariaLabelledBy="adhan-override-silent-label"
              checked={adhanOverrideSilent}
              onChange={onToggleAdhanOverrideSilent}
            />
          </label>
        )}
      </div>
    )}

    <div className="space-y-1 text-start">
      <span className="text-[var(--text-muted)] block">تنبيه قبل الأذان (د)</span>
      <NumberScrub label="تنبيه قبل الأذان" value={draft.adhanLeadMinutes} min={0} max={30} step={1} unit="د" onChange={(n) => { haptic('tick'); updateDraft((p) => ({ ...p, adhanLeadMinutes: n })); }} />
    </div>

    <PrayerDurationControls draft={draft} updateDraft={updateDraft} />

    <div className="space-y-2 pt-1 text-start">
      <span className="text-[var(--text-muted)] block">سلوك التنبيهات أثناء الصمت</span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {SILENCE_OPTIONS.map((opt) => {
          const active = (draft.sanctuarySilenceMode ?? 'silent_inbox') === opt.id;
          return (
            <button
              key={opt.id} type="button" aria-pressed={active}
              onClick={() => updateDraft((p) => ({ ...p, sanctuarySilenceMode: opt.id }))}
              className={`glass-card min-h-[44px] rounded-xl border p-3 text-start transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/12 text-[var(--dr-ink-on-wash)]'
                  : 'border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-primary)] hover:border-[var(--dr-aqua)]/35'
              }`}
            >
              <div className="font-semibold">{opt.title}</div>
              <div className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">{opt.desc}</div>
            </button>
          );
        })}
      </div>
    </div>

    <p className="text-[var(--text-muted)] leading-relaxed text-start">
      تحل مدة الجمعة محل الظهر تلقائياً، ويُكتم الصوت أثناء النوم مع حفظ التنبيهات الصامتة
    </p>
  </SettingsCard>
);
