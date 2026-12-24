import React from 'react';

import type { LifeProfile } from '../../types/dayrhythm';
import type { SanctuarySilenceMode } from '../../services/cloudStateService';
import { NumberScrub } from '../ui/scrub/NumberScrub';
import { haptic } from '../../services/hapticBridge';
import { PrayerDurationControls } from './PrayerDurationControls';
import { SettingsCard, settingsRow } from './SettingsCard';
import { GlassSelect } from '../ui/GlassSelect';
import { GlassSwitch } from '../ui/GlassSwitch';

const SILENCE_OPTIONS: ReadonlyArray<{ id: SanctuarySilenceMode; title: string; desc: string }> = [
  { id: 'silent_inbox', title: 'حفظ في الصامت', desc: 'كتم الصوت وحفظ التنبيه في صندوق الصامت' },
  { id: 'silent_notif', title: 'إشعار صامت', desc: 'إشعار مرئي دون صوت أو اهتزاز' },
  { id: 'vibrate_notif', title: 'اهتزاز وإشعار', desc: 'اهتزاز خفيف وإشعار مرئي دون صوت' },
  { id: 'hide_all', title: 'إخفاء تام', desc: 'إخفاء جميع التنبيهات خلال فترة الصمت' },
];

const SILENCE_SELECT_OPTIONS: ReadonlyArray<{ id: SanctuarySilenceMode; label: string }> = SILENCE_OPTIONS.map(
  (opt) => ({ id: opt.id, label: opt.title }),
);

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
  <SettingsCard title="الصلاة" topic="prayer">
    {(onToggleIncludePrayerAnchors || onToggleAdhanOverrideSilent) && (
      <div>
        {onToggleIncludePrayerAnchors && (
          <label
            htmlFor="include-prayer-anchors-switch"
            className={`${settingsRow} text-start cursor-pointer`}
          >
            <span id="include-prayer-anchors-label" className="dr-phone-body text-xs font-semibold text-ink">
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
            className={`${settingsRow} text-start cursor-pointer`}
          >
            <span id="adhan-override-silent-label" className="dr-phone-body text-xs font-semibold text-ink">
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

    <div className="space-y-1.5 pt-1 text-start">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 flex-1 text-[var(--text-muted)]">سلوك التنبيهات أثناء الصمت</span>
        <GlassSelect
          label="سلوك التنبيهات أثناء الصمت"
          value={draft.sanctuarySilenceMode ?? 'silent_inbox'}
          options={SILENCE_SELECT_OPTIONS}
          onChange={(mode) => updateDraft((p) => ({ ...p, sanctuarySilenceMode: mode }))}
          className="min-w-36 max-w-[55%] shrink-0"
        />
      </div>
      <p className="dr-phone-meta text-xs text-[var(--text-muted)] leading-relaxed">
        {SILENCE_OPTIONS.find((opt) => opt.id === (draft.sanctuarySilenceMode ?? 'silent_inbox'))?.desc}
      </p>
    </div>

    <p className="text-[var(--text-muted)] leading-relaxed text-start">
      الجمعة تستبدل الظهر تلقائيًا
    </p>
  </SettingsCard>
);
