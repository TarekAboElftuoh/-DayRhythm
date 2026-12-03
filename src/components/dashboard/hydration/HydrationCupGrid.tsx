import React from 'react';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { cupViewCount } from '../../../engines/hydration/hydrationDays';
import type { AppLanguage, DailyRhythmPlan, HydrationDayLog } from '../../../types/dayrhythm';
import { Pressable } from '../../ui/Pressable';
import { isCupLate, type CupRules } from './cupState';

/** Wrapping cup buttons; cups logged past a lowered target stay visible so they can be unticked. */
export const HydrationCupGrid: React.FC<{
  language: AppLanguage;
  slots: HydrationDayLog['slots'];
  scheduledSlots: DailyRhythmPlan['hydrationSlots'];
  onToggleWaterSlot: (index: number) => void;
} & CupRules> = ({ language, slots, scheduledSlots, onToggleWaterSlot, nowMinutes, lowEnergyActive, waterPaused }) => (
  <div className="flex flex-wrap items-center gap-1.5">
    {Array.from({ length: cupViewCount(scheduledSlots.length, slots) }, (_, idx) => {
      const filled = Boolean(slots[idx]);
      const plan = scheduledSlots[idx];
      const late = isCupLate(scheduledSlots, slots, idx, { nowMinutes, lowEnergyActive, waterPaused });
      return (
        <Pressable
          key={idx}
          type="button"
          onClick={() => onToggleWaterSlot(idx)}
          aria-pressed={filled}
          title={`كوب ${idx + 1} · ${plan ? formatMinutes12h(plan.timeMinutes, language) : 'إضافي'}${late ? ' · متأخر' : ''}`}
          className={`flex-1 min-w-9 min-h-9 max-sm:min-w-11 max-sm:min-h-11 pointer-coarse:min-w-11 pointer-coarse:min-h-11 rounded-xl font-mono-tabular text-xs font-bold flex items-center justify-center cursor-pointer select-none ${
            filled
              ? 'bg-[var(--dr-aqua)] text-black hover:bg-[var(--dr-aqua-strong)]'
              : late
                // amber-300 darkens in Day mode on its own
                ? 'bg-transparent border border-amber-300/70 text-amber-300 hover:bg-white/[0.06]'
                : 'bg-white/[0.04] border border-[var(--border-subtle)] text-zinc-400 hover:bg-white/[0.1] hover:text-white'
          }`}
        >
          {idx + 1}
        </Pressable>
      );
    })}
  </div>
);
