import React, { useEffect, useRef } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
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
import { CALM_REVEAL_EASE, useCalmDialReveal } from './useCalmDialReveal';
import type { MagnetPeriodOption } from './useHabitMagnets';

const CHIP = 'dr-press dr-press--chip shrink-0 snap-start min-h-[44px] px-3 py-1 rounded-xl border cursor-pointer text-xs font-semibold transition-colors duration-[220ms] ease-out';
const ON = 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]';
const OFF = 'border-hairline bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-ink';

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

/** Anchor chips, then the single gap strip of the linked anchor. The unlinked gap slot is compact on phones. */
export const HabitMagnetStrip: React.FC<HabitMagnetStripProps> = ({
  periods, magnet, slot, sideReason, habitName, habitEmoji, anyFree, isDragging = false, onLink, onDetach, onAnyFree,
}) => {
  const picked: HabitMagnetPeriod | null = magnet?.period ?? null;
  const reduced = useReducedMotion();
  const rowRef = useRef<HTMLDivElement>(null);
  const liveMagnet = magnet && !anyFree ? magnet : null;
  const liveKey = liveMagnet ? `${liveMagnet.period}:${liveMagnet.edge}` : '';
  const revealed = useCalmDialReveal({ magnet: liveMagnet, slot }, liveKey, isDragging);
  const shownMagnet = revealed.magnet;
  const shownSlot = revealed.slot;
  const drawerTransition = { duration: reduced ? 0 : 0.28, ease: CALM_REVEAL_EASE };
  const rangeTransition = { duration: reduced ? 0 : 0.24, ease: CALM_REVEAL_EASE };
  const yOffset = reduced ? 0 : -4;
  // Keep the picked chip visible in the phone's sideways row, without scrolling mid-drag or scrolling the modal itself.
  useEffect(() => {
    if (isDragging) return;
    const row = rowRef.current;
    const chip = row?.querySelector('[aria-pressed="true"]');
    if (!row || !chip) return;
    const a = chip.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    // Rects are measured while the sheet is still scaled in; scrollLeft is in layout px.
    const k = row.offsetWidth / b.width || 1;
    if (a.left < b.left) row.scrollLeft += (a.left - b.left) * k;
    else if (a.right > b.right) row.scrollLeft += (a.right - b.right) * k;
  }, [picked, anyFree, isDragging]);

  const pick = (period: HabitMagnetPeriod) => {
    const sides = anchorSides(period);
    // "after" first, unless only "before" has room.
    const edge = [...sides].reverse().find((e) => !sideReason(period, e)) ?? sides[sides.length - 1];
    onLink(edgeChoice(magnet, period, edge));
    haptic('click');
  };
  const label = periods.find((p) => p.period === shownMagnet?.period)?.labelAr ?? '';
  const result = !shownSlot
    ? '—'
    : shownSlot.blocked
      ? shownSlot.blocked.reasonAr
      // A reminder has no length: one time, not a range.
      : `${shownSlot.afterNapAr ? `${shownSlot.afterNapAr} · ` : ''}${formatMinutes12h(shownSlot.startMin, 'ar')}${shownSlot.endMin > shownSlot.startMin ? ` – ${formatMinutes12h(shownSlot.endMin, 'ar')}` : ''}`;

  return (
    <div className="w-full space-y-2" dir="rtl">
      <div ref={rowRef} className="flex gap-2 overflow-x-auto px-1 py-1 scroll-px-1 snap-x sm:px-0 sm:flex-wrap sm:justify-center" role="group" aria-label="ربط بوقت" onKeyDown={walkChips}>
        {periods.map((p) => (
          <button
            key={p.period}
            type="button"
            aria-pressed={picked === p.period}
            onClick={() => picked !== p.period && pick(p.period)}
            className={`${CHIP} flex flex-col items-center justify-center leading-snug ${picked === p.period ? ON : OFF}`}
          >
            <span>{p.labelAr}</span>
            <bdi dir="ltr" className="text-[11px] font-mono-tabular font-medium text-[var(--text-muted)] whitespace-nowrap">{p.rangeAr}</bdi>
          </button>
        ))}
        <button type="button" aria-pressed={anyFree} onClick={onAnyFree} className={`${CHIP} inline-flex items-center gap-2 ${anyFree ? ON : OFF}`}>
          <FluentEmoji emoji={DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].emoji} size={14} />
          {DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].labelAr}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {shownMagnet && (
          <m.div
            key="magnet-range-drawer"
            initial={{ opacity: 0, height: 0, y: yOffset }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: yOffset }}
            transition={rangeTransition}
            className="overflow-hidden"
          >
            <MagnetRangePicker magnet={shownMagnet} periods={periods} slot={shownSlot} onChange={onLink} />
          </m.div>
        )}
      </AnimatePresence>

      <div className={`flex flex-col items-center justify-center ${shownMagnet ? 'pt-1' : 'py-1'}`}>
        <AnimatePresence initial={false} mode="wait">
          {shownMagnet ? (
            <m.div
              key="magnet-gap-drawer"
              initial={{ opacity: 0, height: 0, y: yOffset }}
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={{ opacity: 0, height: 0, y: yOffset }}
              transition={drawerTransition}
              className="w-full overflow-hidden flex flex-col items-center"
            >
              <HabitGapStrip
                magnet={shownMagnet}
                habitEmoji={habitEmoji}
                habitName={habitName}
                anchorEmoji={PERIOD_EMOJI[shownMagnet.period]}
                anchorLabelAr={label}
                resultAr={result}
                blocked={Boolean(shownSlot?.blocked)}
                sideReason={(edge) => (anchorSides(shownMagnet.period).includes(edge) ? sideReason(shownMagnet.period, edge) : 'لا تتاح هذه الجهة لهذا الوقت')}
                onChange={onLink}
              />
              <button
                type="button"
                onClick={onDetach}
                className="dr-press text-xs text-[var(--text-muted)] hover:text-ink underline cursor-pointer min-h-[44px] px-3 py-2 transition-colors duration-200"
              >
                فك الربط
              </button>
            </m.div>
          ) : (
            <m.p
              key="magnet-hint"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={rangeTransition}
              className="text-xs text-[var(--text-muted)]"
            >
              اختر وقتاً لربط العادة به
            </m.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
