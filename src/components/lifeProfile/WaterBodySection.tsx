import React, { useState } from 'react';
import { Droplets, Lock, Unlock } from 'lucide-react';
import type { DailyRhythmPlan, LifeProfile } from '../../types/dayrhythm';
import { NumberScrub } from '../ui/scrub/NumberScrub';
import { haptic } from '../../services/hapticBridge';
import { SettingsCard } from './SettingsCard';
import { NUMERIC_FIELD_BOUNDS } from './types';

export const WaterBodySection: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  previewPlan: DailyRhythmPlan;
}> = ({ draft, updateDraft, previewPlan }) => {
  const [unlockHeight, setUnlockHeight] = useState(false);
  const weight = NUMERIC_FIELD_BOUNDS.weightKg;
  const set = (key: 'weightKg' | 'heightCm' | 'cupSizeMl') => (n: number) => {
    haptic('tick');
    updateDraft((p) => ({ ...p, [key]: n }));
  };

  return (
    <SettingsCard title="الماء والجسم" Icon={Droplets}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="space-y-1">
          <span className="text-zinc-400 block">الوزن (كجم)</span>
          <NumberScrub label="الوزن" value={draft.weightKg} min={weight.min} max={weight.max} step={0.1} typedHint onChange={set('weightKg')} />
        </div>
        <div className="space-y-1">
          <span className="text-zinc-400 flex items-center justify-between">
            <span>الطول (سم)</span>
            <button
              type="button" onClick={() => setUnlockHeight((v) => !v)}
              className="text-zinc-400 hover:text-[var(--dr-aqua)] flex items-center gap-0.5 cursor-pointer"
            >
              {unlockHeight ? <Unlock strokeWidth={1.75} className="w-4 h-4" /> : <Lock strokeWidth={1.75} className="w-4 h-4" />}
              <span>{unlockHeight ? 'قفل' : 'تعديل'}</span>
            </button>
          </span>
          <div className={unlockHeight ? '' : 'pointer-events-none opacity-40'}>
            <NumberScrub label="الطول" value={draft.heightCm} min={120} max={230} step={1} onChange={set('heightCm')} />
          </div>
        </div>
        <div className="space-y-1">
          <span className="text-zinc-400 block">حجم الكوب (100–1000 مل)</span>
          <NumberScrub label="حجم الكوب" value={draft.cupSizeMl} min={100} max={1000} step={1} unit="مل" onChange={set('cupSizeMl')} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-black/30 px-3 py-2">
        <span className="text-zinc-300 font-semibold">الماء اليومي المحسوب</span>
        <span className="font-mono-tabular text-[var(--dr-aqua)]">
          العادي: {previewPlan.normalTargetCups} كوب ({previewPlan.normalTargetMl} مل) · الصيام: {previewPlan.fastingTargetCups} كوب ({previewPlan.fastingMinTargetMl} مل)
        </span>
      </div>
    </SettingsCard>
  );
};
