import React from 'react';
import { Clock, Droplet, Pause, Plus } from 'lucide-react';
import { FluentEmoji } from '../../FluentEmoji';
import { EmptyState } from '../../ui/EmptyState';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { cupViewCount } from '../../../engines/hydration/hydrationDays';
import type { AppLanguage, DailyRhythmPlan, HydrationDayLog } from '../../../types/dayrhythm';
import { Pressable } from '../../ui/Pressable';
import { clearUndoOffer, offerUndo, readUndoOffer } from '../../ui/undoStore';
import {
  cupStateLabelAr,
  resolveCupVisualState,
  type CupRules,
  type CupVisualState,
} from './cupState';
import { useCupLongPress } from './useCupLongPress';
import { TimeText } from '../../ui/TimeText';
import { useTr } from '../../../engines/i18nLive';

// Matches the "+" GlassButton: rounded-xl, hairline rim, solid aqua when active.
const TILE_BASE =
  'relative min-h-11 min-w-11 px-1 py-0.5 rounded-xl border flex flex-col items-center justify-center cursor-pointer select-none [-webkit-touch-callout:none] transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)]';

const REST = 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-active)]';

const TILE_TONE: Record<CupVisualState, string> = {
  logged: 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)] text-on-accent',
  'logged-extra': 'border-dashed border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]',
  late: 'border-[var(--dr-warning)]/60 bg-[var(--dr-warning)]/10 text-ink',
  paused: 'border-dashed border-[var(--border-locked)] bg-[var(--bg-locked)] text-[var(--text-muted)]',
  elapsed: REST,
  next: 'border-[var(--dr-aqua)]/55 bg-[var(--dr-aqua)]/10 text-[var(--dr-ink-on-wash)]',
  upcoming: REST,
  unscheduled: `${REST} border-dashed`,
};

/** Refined cup tile grid (>=44px touch target); cups logged past a lowered target stay visible so they can be unticked. */
export const HydrationCupGrid: React.FC<{
  language: AppLanguage;
  slots: HydrationDayLog['slots'];
  scheduledSlots: DailyRhythmPlan['hydrationSlots'];
  onToggleWaterSlot: (index: number) => void;
  nextIndex?: number;
  isFastingToday?: boolean;
  isHistorical?: boolean;
} & CupRules> = ({
  language,
  slots,
  scheduledSlots,
  onToggleWaterSlot,
  nextIndex,
  nowMinutes,
  lowEnergyActive,
  waterPaused,
  isFastingToday = false,
  isHistorical = false,
}) => {
  const tr = useTr();
  const { revealed, bind } = useCupLongPress();
  if (scheduledSlots.length === 0 && !slots.some(Boolean)) {
    return (
      <EmptyState
        icon={Droplet}
        title={tr('لا أكواب مجدولة اليوم', 'No cups scheduled today')}
        actionLabel={tr('تسجيل كوب', 'Log a cup')}
        onAction={() => onToggleWaterSlot(0)}
      />
    );
  }

  const rules: CupRules = { nowMinutes, lowEnergyActive, waterPaused };
  const totalTiles = cupViewCount(scheduledSlots.length, slots);
  const handleCupToggle = (idx: number, filled: boolean) => {
    onToggleWaterSlot(idx);
    if (filled) {
      offerUndo({
        id: `hydration-cup-${idx}-${Date.now()}`,
        label: tr('أُلغي تسجيل كوب', 'Cup unlogged'),
        onUndo: () => onToggleWaterSlot(idx),
      });
    } else if (readUndoOffer()?.id.startsWith(`hydration-cup-${idx}-`)) {
      clearUndoOffer();
    }
  };

  return (
    <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-8 gap-1.5" dir={tr('rtl', 'ltr')}>
      {Array.from({ length: totalTiles }, (_, idx) => {
        const filled = Boolean(slots[idx]);
        const plan = scheduledSlots[idx];
        const state = resolveCupVisualState({
          scheduled: scheduledSlots,
          logged: slots,
          idx,
          rules,
          nextIndex,
          isHistorical,
        });
        const isWakeElectrolyte = plan?.kind === 'wake_electrolyte';
        const wakeTone =
          isWakeElectrolyte && state === 'upcoming' ? 'border-[var(--dr-aqua)]/45' : '';
        const label = isWakeElectrolyte
          ? plan.silent || isFastingToday
            ? tr('كوب الإفطار', 'Iftar cup')
            : tr('كوب الاستيقاظ', 'Wake-up cup')
          : tr(`كوب ${idx + 1}`, `Cup ${idx + 1}`);
        const timeText = plan ? formatMinutes12h(plan.timeMinutes, language) : tr('إضافي', 'Extra');
        const press = bind(idx);
        const description = `${label} · ${timeText} · ${cupStateLabelAr(state)}`;

        return (
          <Pressable
            key={idx}
            type="button"
            onClick={() => { if (!press.consumeClick()) handleCupToggle(idx, filled); }}
            onPointerDown={press.onPointerDown}
            onPointerUp={press.onPointerUp}
            onPointerLeave={press.onPointerLeave}
            onPointerCancel={press.onPointerCancel}
            onBlur={press.onBlur}
            onContextMenu={press.onContextMenu}
            aria-pressed={filled}
            aria-label={description}
            className={`group ${TILE_BASE} ${TILE_TONE[state]} ${wakeTone}`}
          >
            <span className="inline-flex items-center justify-center gap-1 leading-none">
              <bdi dir="ltr" className="font-mono-tabular text-sm font-semibold">
                {idx + 1}
              </bdi>
              {state === 'logged-extra' && <Plus className="w-3 h-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
              {state === 'paused' && <Pause className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />}
              {state === 'elapsed' && <Clock className="w-3 h-3 shrink-0 opacity-75" strokeWidth={2} aria-hidden="true" />}
              {state === 'next' && !isWakeElectrolyte && (
                <FluentEmoji emoji="💧" size={14} className="shrink-0" />
              )}
              {isWakeElectrolyte && state !== 'logged' && state !== 'paused' && (
                <FluentEmoji emoji="🌅" size={14} className="shrink-0" />
              )}
            </span>

            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-full inset-x-0 z-20 mx-auto mb-1 w-max whitespace-nowrap rounded-lg border border-[var(--border-active)] bg-[var(--bg-surface)] px-2 py-1 font-mono-tabular text-[11px] leading-4 text-ink transition-opacity duration-200 ease-out motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 ${revealed === idx ? 'opacity-100' : 'opacity-0'}`}
            >
              {plan ? <TimeText value={timeText} /> : timeText}
            </span>

          </Pressable>
        );
      })}
    </div>
  );
};
