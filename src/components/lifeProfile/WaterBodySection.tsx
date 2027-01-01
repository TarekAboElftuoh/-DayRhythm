import React, { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import type { DailyRhythmPlan, LifeProfile } from '../../types/dayrhythm';
import { minCupSizeForProfile } from '../../engines/rhythm/constants';
import { NumberScrub } from '../ui/scrub/NumberScrub';
import { haptic } from '../../services/hapticBridge';
import { SettingsCard, settingsRow } from './SettingsCard';
import { GlassSwitch } from '../ui/GlassSwitch';
import { NUMERIC_FIELD_BOUNDS, type WaterRemindersControl } from './types';

export const WaterBodySection: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  previewPlan: DailyRhythmPlan;
  reminders?: WaterRemindersControl;
}> = ({ draft, updateDraft, previewPlan, reminders }) => {
  const [unlockHeight, setUnlockHeight] = useState(false);
  const weight = NUMERIC_FIELD_BOUNDS.weightKg;
  const minCupMl = minCupSizeForProfile(draft);
  const set = (key: 'weightKg' | 'heightCm' | 'cupSizeMl') => (n: number) => {
    haptic('tick');
    updateDraft((p) => {
      const next = { ...p, [key]: n };
      const floor = minCupSizeForProfile(next);
      return next.cupSizeMl < floor ? { ...next, cupSizeMl: floor } : next;
    });
  };

  return (
    <SettingsCard title="الماء والجسم" topic="water">
      <div className="grid grid-cols-1 sm:grid-cols-3 sm:items-end gap-3 text-start">
        <div className="space-y-2">
          <span className="flex pointer-fine:sm:min-h-[36px] items-center text-[var(--text-muted)]">الوزن (كجم)</span>
          <NumberScrub label="الوزن" value={draft.weightKg} min={weight.min} max={weight.max} step={0.1} typedHint onChange={set('weightKg')} />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-[var(--text-muted)]">
            <span>الطول (سم)</span>
            <button
              type="button"
              aria-pressed={unlockHeight}
              onClick={() => setUnlockHeight((v) => !v)}
              className="dr-press min-h-[44px] px-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--dr-aqua)] flex items-center gap-1 cursor-pointer transition-colors"
            >
              {unlockHeight ? <Unlock strokeWidth={1.75} className="w-4 h-4 shrink-0" /> : <Lock strokeWidth={1.75} className="w-4 h-4 shrink-0" />}
              <span>{unlockHeight ? 'قفل' : 'تعديل'}</span>
            </button>
          </div>
          <div className={unlockHeight ? '' : 'pointer-events-none opacity-40'}>
            <NumberScrub label="الطول" value={draft.heightCm} min={120} max={230} step={1} onChange={set('heightCm')} />
          </div>
        </div>
        <div className="space-y-2">
          <span className="flex pointer-fine:sm:min-h-[36px] items-center text-[var(--text-muted)]">حجم الكوب (مل)</span>
          <NumberScrub label="حجم الكوب" value={draft.cupSizeMl} min={minCupMl} max={1000} step={1} unit="مل" onChange={set('cupSizeMl')} />
        </div>
      </div>

      <div>
      <div className={`${settingsRow} flex-wrap text-start`}>
        <span className="text-ink dr-phone-meta font-semibold">الهدف اليومي للماء</span>
        <span className="font-mono-tabular text-[var(--dr-aqua)]">
          العادي {previewPlan.normalTargetCups} كوب ({previewPlan.normalTargetMl} مل) · الصيام {previewPlan.fastingTargetCups} كوب ({previewPlan.fastingMinTargetMl} مل)
        </span>
      </div>

      {reminders && (
        <div className={`${settingsRow} flex-wrap text-start`}>
          <span id="water-reminders-label" className="text-ink dr-phone-body font-semibold">تذكير الماء</span>
          <div className="ms-auto flex items-center gap-2">
            {reminders.permission !== 'granted' && reminders.permission !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void reminders.onRequestPermission()}
                className="dr-press min-h-[44px] px-3 rounded-xl glass-btn text-[var(--dr-ink-on-wash)] dr-phone-meta text-xs font-medium cursor-pointer"
              >
                الإشعارات
              </button>
            )}
            <GlassSwitch ariaLabelledBy="water-reminders-label" checked={reminders.enabled} onChange={reminders.onToggle} />
          </div>
        </div>
      )}
      </div>
    </SettingsCard>
  );
};
