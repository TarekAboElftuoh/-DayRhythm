import React, { useEffect, useRef } from 'react';
import type { HabitMagnet, HabitMagnetPeriod } from '../../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../../engines/lifeRhythmEngine';
import { anchorSides, type AnchorSide } from '../../../engines/rhythm/anchorMatrix';
import type { HabitMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { haptic } from '../../../services/hapticBridge';
import { FluentEmoji } from '../../FluentEmoji';
import { HabitGapStrip } from '../../habits/HabitGapStrip';
import { edgeChoice } from './habitChoiceConflict';
import { MagnetRangePicker } from './MagnetRangePicker';
import type { MagnetPeriodOption } from './useHabitMagnets';

const CHIP = 'shrink-0 snap-start min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border cursor-pointer text-xs font-bold transition-[transform,opacity] duration-[190ms] active:scale-95';
const ON = 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]';
const OFF = 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white text-[var(--text-muted)]';

const PERIOD_EMOJI: Record<HabitMagnetPeriod, string> = {
  fajr: '🕌', dhuhr: '🕌', asr: '🕌', maghrib: '🕌', isha: '🕌',
  'sun-morning': '🌞', 'sun-noon': '☀️', 'sun-evening': '🌇', wake: '⏰', sleep: '😴',
};

/** Arrow keys walk the chips (RTL: left is forward); Enter is the button's own click. */
const walkChips = (e: React.KeyboardEvent<HTMLDivElement>) => {
  const step = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;
  if (!step) return;
  const chips = [...e.currentTarget.querySelectorAll('button')];
  const next = chips[chips.indexOf(e.target as HTMLButtonElement) + step];
  if (next) {
    e.preventDefault();
    next.focus();
  }
};

export interface HabitMagnetStripProps {
  periods: MagnetPeriodOption[];
  magnet: HabitMagnet | null;
  slot: HabitMagnetSlot | undefined;
  sideReason: (period: HabitMagnetPeriod, edge: AnchorSide) => string | null;
  habitName: string;
  habitEmoji: string;
  anyFree: boolean;
  isDragging?: boolean;
  onLink: (magnet: HabitMagnet) => void;
  onDetach: () => void;
  onAnyFree: () => void;
}

/** Anchor chips, then the single gap strip of the linked anchor. Both rows keep their height. */
export const HabitMagnetStrip: React.FC<HabitMagnetStripProps> = ({
  periods, magnet, slot, sideReason, habitName, habitEmoji, anyFree, isDragging = false, onLink, onDetach, onAnyFree,
}) => {
  const picked: HabitMagnetPeriod | null = magnet?.period ?? null;
  const rowRef = useRef<HTMLDivElement>(null);
  // Keep the picked chip visible in the phone's sideways row, without scrolling mid-drag or scrolling the modal itself.
  useEffect(() => {
    if (isDragging) return;
    const row = rowRef.current;
    const chip = row?.querySelector('[aria-pressed="true"]');
    if (!row || !chip) return;
    const a = chip.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    if (a.left < b.left) row.scrollLeft += a.left - b.left;
    else if (a.right > b.right) row.scrollLeft += a.right - b.right;
  }, [picked, anyFree, isDragging]);

  const pick = (period: HabitMagnetPeriod) => {
    const sides = anchorSides(period);
    // "after" first, unless only "before" has room.
    const edge = [...sides].reverse().find((e) => !sideReason(period, e)) ?? sides[sides.length - 1];
    onLink(edgeChoice(magnet, period, edge));
    haptic('click');
  };
  const label = periods.find((p) => p.period === picked)?.labelAr ?? '';
  const result = !slot
    ? '—'
    : slot.blocked
      ? slot.blocked.reasonAr
      // A reminder has no length: one time, not a range.
      : `${slot.afterNapAr ? `${slot.afterNapAr} · ` : ''}${formatMinutes12h(slot.startMin, 'ar')}${slot.endMin > slot.startMin ? ` – ${formatMinutes12h(slot.endMin, 'ar')}` : ''}`;

  return (
    <div className="w-full space-y-2" dir="rtl">
      <div ref={rowRef} className="flex gap-1.5 overflow-x-auto px-3 scroll-px-3 snap-x [mask-image:linear-gradient(to_right,transparent,#000_12px,#000_calc(100%_-_12px),transparent)] sm:[mask-image:none] sm:px-0 sm:flex-wrap sm:justify-center py-0.5" role="group" aria-label="ربط بوقت" onKeyDown={walkChips}>
        {periods.map((p) => (
          <button
            key={p.period}
            type="button"
            aria-pressed={picked === p.period}
            onClick={() => picked !== p.period && pick(p.period)}
            className={`${CHIP} flex flex-col items-center justify-center leading-tight ${picked === p.period ? ON : OFF}`}
          >
            <span>{p.labelAr}</span>
            <span className="text-[10px] font-medium text-[var(--text-muted)] whitespace-nowrap">{p.rangeAr}</span>
          </button>
        ))}
        <button type="button" aria-pressed={anyFree} onClick={onAnyFree} className={`${CHIP} inline-flex items-center gap-1.5 ${anyFree ? ON : OFF}`}>
          <FluentEmoji emoji={DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].emoji} size={14} />
          {DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].labelAr}
        </button>
      </div>

      {magnet && !anyFree && <MagnetRangePicker magnet={magnet} periods={periods} slot={slot} onChange={onLink} />}

      <div className="h-[124px] flex flex-col items-center justify-center">
        {magnet ? (
          <HabitGapStrip
            magnet={magnet}
            habitEmoji={habitEmoji}
            habitName={habitName}
            anchorEmoji={PERIOD_EMOJI[magnet.period]}
            anchorLabelAr={label}
            resultAr={result}
            blocked={Boolean(slot?.blocked)}
            sideReason={(edge) => (anchorSides(magnet.period).includes(edge) ? sideReason(magnet.period, edge) : 'هذا المرسى لا يقبل هذه الجهة')}
            onChange={onLink}
          />
        ) : (
          <p className="text-xs text-[var(--text-muted)]">اختر مرسى لربط العادة به</p>
        )}
        <button
          type="button"
          onClick={onDetach}
          disabled={!magnet}
          aria-hidden={!magnet}
          tabIndex={magnet ? 0 : -1}
          className={`text-[11px] text-[var(--text-muted)] underline cursor-pointer min-h-11 px-2 py-1 transition-[opacity,transform] duration-150 ${
            magnet ? 'opacity-100 scale-100' : 'opacity-0 scale-95 invisible pointer-events-none'
          }`}
        >
          فك الربط
        </button>
      </div>
    </div>
  );
};
