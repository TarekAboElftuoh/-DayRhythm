import React from 'react';
import type { LifeProfile } from '../../types/rhythm/profile';
import { GlassSwitch } from '../ui/GlassSwitch';

/** Settings row. Goes through the draft, so it persists only when the user saves. */
export const CapacityToggle: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
}> = ({ draft, updateDraft }) => (
  <div dir="rtl" className="glass-card flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-xs">
    <span className="text-zinc-200 font-semibold">مؤشر سقف ساعات اليوم</span>
    <GlassSwitch
      checked={!draft.hideDailyCapacity}
      ariaLabel="مؤشر سقف ساعات اليوم"
      onChange={(show) => updateDraft((prev) => ({ ...prev, hideDailyCapacity: !show }))}
    />
  </div>
);
