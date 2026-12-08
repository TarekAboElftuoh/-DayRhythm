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
      const isWakeElectrolyte = plan?.kind === 'wake_electrolyte';
      return (
        <Pressable
          key={idx}
          type="button"
          onClick={() => onToggleWaterSlot(idx)}
          aria-pressed={filled}
          title={`${isWakeElectrolyte ? 'كوب الاستيقاظ · إلكترولايت' : `كوب ${idx + 1}`} · ${plan ? formatMinutes12h(plan.timeMinutes, language) : 'إضافي'}${late ? ' · متأخر' : ''}`}
          className={`flex-1 min-w-9 min-h-8 max-sm:min-w-10 max-sm:min-h-10 pointer-coarse:min-w-10 pointer-coarse:min-h-10 rounded-xl font-mono-tabular text-xs font-bold flex items-center justify-center gap-0.5 cursor-pointer select-none ${
            isWakeElectrolyte
              ? filled
                ? 'bg-[#FBBF24] text-black hover:bg-[#FCD34D] shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                : 'bg-[#FBBF24]/10 border border-[#FBBF24]/75 text-[#FBBF24] shadow-[0_0_12px_rgba(251,191,36,0.2)] hover:bg-[#FBBF24]/18'
              : filled
                ? 'bg-[var(--dr-aqua)] text-black hover:bg-[var(--dr-aqua-strong)]'
                : late
                  // amber-300 darkens in Day mode on its own
                  ? 'bg-transparent border border-amber-300/70 text-amber-300 hover:bg-white/[0.06]'
                  : 'bg-white/[0.04] border border-[var(--border-subtle)] text-zinc-400 hover:bg-white/[0.1] hover:text-white'
          }`}
        >
          {isWakeElectrolyte && <span className="text-[10px] leading-none" aria-hidden="true">⚡</span>}
          <span>{idx + 1}</span>
        </Pressable>
      );
    })}
  </div>
);
