import React, { useState } from 'react';
import type { LifeProfile } from '../../types/rhythm/profile';
import { applyCeilingHours, CEILING_HOURS_MAX, CEILING_HOURS_MIN } from '../lifeProfile/draftState';
import { GlassSwitch } from '../ui/GlassSwitch';
import { DEFAULT_CAPACITY_HOURS } from './dailyCapacity';

/** Settings rows. Both go through the draft, so they persist only when the user saves. */
export const CapacityToggle: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
}> = ({ draft, updateDraft }) => {
  /** Raw text while typing; clamping each keystroke would make "12" impossible to enter. */
  const [text, setText] = useState<string | null>(null);
  const change = (raw: string) => {
    setText(raw);
    const n = Number(raw);
    if (raw.trim() && n >= CEILING_HOURS_MIN && n <= CEILING_HOURS_MAX) updateDraft((prev) => applyCeilingHours(prev, n));
  };
  const commit = () => {
    if (text === null) return;
    updateDraft((prev) => applyCeilingHours(prev, text.trim() ? Number(text) : DEFAULT_CAPACITY_HOURS));
    setText(null);
  };

  return (
    <div dir="rtl" className="glass-card space-y-2 rounded-xl border px-3.5 py-3 text-xs">
      <div className="flex items-center justify-between gap-3">
        <span className="text-zinc-200 font-semibold">مؤشر سقف ساعات اليوم</span>
        <GlassSwitch
          checked={!draft.hideDailyCapacity}
          ariaLabel="مؤشر سقف ساعات اليوم"
          onChange={(show) => updateDraft((prev) => ({ ...prev, hideDailyCapacity: !show }))}
        />
      </div>
      {!draft.hideDailyCapacity && (
        <label className="flex items-center justify-between gap-3">
          <span className="text-zinc-400">
            السقف اليومي بالساعات (<bdi dir="ltr">{CEILING_HOURS_MIN}–{CEILING_HOURS_MAX}</bdi>)
          </span>
          <input
            type="number"
            inputMode="decimal"
            dir="ltr"
            min={CEILING_HOURS_MIN}
            max={CEILING_HOURS_MAX}
            step={0.5}
            value={text ?? String(draft.dailyCapacityHours || DEFAULT_CAPACITY_HOURS)}
            onChange={(e) => change(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
            className="w-20 min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-locked)] px-3 text-center text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--dr-aqua)]"
          />
        </label>
      )}
    </div>
  );
};
