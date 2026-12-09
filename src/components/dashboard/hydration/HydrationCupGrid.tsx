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
  <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5">
    {Array.from({ length: cupViewCount(scheduledSlots.length, slots) }, (_, idx) => {
      const filled = Boolean(slots[idx]);
      const plan = scheduledSlots[idx];
      const late = isCupLate(scheduledSlots, slots, idx, { nowMinutes, lowEnergyActive, waterPaused });
      const isWakeElectrolyte = plan?.kind === 'wake_electrolyte';
      return (
        <Pressable
          key={idx}
          type="button"
          onClick={() => onToggleWaterSlot(idx)}
          aria-pressed={filled}
          title={`${isWakeElectrolyte ? 'كوب الاستيقاظ · إلكترولايت' : `كوب ${idx + 1}`} · ${plan ? formatMinutes12h(plan.timeMinutes, language) : 'إضافي'}${late ? ' · متأخر' : ''}`}
          className={`min-h-[44px] rounded-xl font-mono-tabular text-xs font-bold flex items-center justify-center gap-0.5 cursor-pointer select-none ${
            isWakeElectrolyte
              ? filled
                ? 'bg-[#FBBF24] text-black hover:bg-[#FCD34D]'
                : 'bg-[#FBBF24]/10 border border-[#FBBF24]/75 text-[#FBBF24] hover:bg-[#FBBF24]/18'
              : filled
                ? 'glass-btn glass-btn--primary'
                : late
                  // amber-300 darkens in Day mode on its own
                  ? 'bg-transparent border border-amber-300/70 text-amber-300 hover:bg-white/[0.06]'
                  : 'bg-white/[0.04] border border-[var(--border-subtle)] text-zinc-400 hover:bg-white/[0.1] hover:text-white'
          }`}
        >
          <span>{idx + 1}</span>
        </Pressable>
      );
    })}
  </div>
);
