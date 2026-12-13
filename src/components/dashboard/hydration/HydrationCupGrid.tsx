import React from 'react';
import { Droplet } from 'lucide-react';
import { EmptyState } from '../../ui/EmptyState';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { cupViewCount } from '../../../engines/hydration/hydrationDays';
import type { AppLanguage, DailyRhythmPlan, HydrationDayLog } from '../../../types/dayrhythm';
import { Pressable } from '../../ui/Pressable';
import { isCupLate, type CupRules } from './cupState';

/** Compact cup grid (36px face, 44px tap area); cups logged past a lowered target stay visible so they can be unticked. */
export const HydrationCupGrid: React.FC<{
  language: AppLanguage;
  slots: HydrationDayLog['slots'];
  scheduledSlots: DailyRhythmPlan['hydrationSlots'];
  onToggleWaterSlot: (index: number) => void;
  nextIndex?: number;
} & CupRules> = ({ language, slots, scheduledSlots, onToggleWaterSlot, nextIndex, nowMinutes, lowEnergyActive, waterPaused }) => {
  if (scheduledSlots.length === 0 && !slots.some(Boolean)) {
    return (
      <EmptyState icon={Droplet} title="لا أكواب مجدولة اليوم" actionLabel="تسجيل كوب" onAction={() => onToggleWaterSlot(0)} />
    );
  }

  return (
    <div className="grid grid-cols-6 lg:grid-cols-12 gap-2">
      {Array.from({ length: cupViewCount(scheduledSlots.length, slots) }, (_, idx) => {
        const filled = Boolean(slots[idx]);
        const plan = scheduledSlots[idx];
        const late = isCupLate(scheduledSlots, slots, idx, { nowMinutes, lowEnergyActive, waterPaused });
        const isWakeElectrolyte = plan?.kind === 'wake_electrolyte';
        const label = isWakeElectrolyte ? (plan.silent ? 'كوب الإفطار' : 'كوب الاستيقاظ') : `كوب ${idx + 1}`;
        const description = `${label} · ${plan ? formatMinutes12h(plan.timeMinutes, language) : 'إضافي'}${late ? ' · متأخر' : ''}`;
        return (
          <Pressable
            key={idx}
            type="button"
            onClick={() => onToggleWaterSlot(idx)}
            aria-pressed={filled}
            aria-label={description}
            title={description}
            className={`relative h-9 min-w-0 after:absolute after:-inset-[5px] after:content-[''] ${idx === nextIndex && !filled ? 'ring-2 ring-[var(--dr-aqua)]' : ''} rounded-xl border font-mono-tabular text-sm font-semibold cursor-pointer transition-colors ${
              filled
                ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)] text-on-accent sun:bg-[var(--dr-aqua-strong)]'
                : isWakeElectrolyte
                  ? 'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-ink hover:border-[var(--dr-aqua)]'
            }`}
          >
            <bdi dir="ltr">{idx + 1}</bdi>
            {late && <span aria-hidden="true" className="absolute top-1 end-1 size-2 rounded-full bg-amber-400 sun:bg-amber-700" />}
          </Pressable>
        );
      })}
    </div>
  );
};
