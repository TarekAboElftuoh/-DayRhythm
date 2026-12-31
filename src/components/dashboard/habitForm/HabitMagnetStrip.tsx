import React, { useEffect, useRef } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import type { HabitMagnet, HabitMagnetPeriod } from '../../../types/dayrhythm';
import { anchorSides, type AnchorSide } from '../../../engines/rhythm/anchorMatrix';
import type { HabitMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { haptic } from '../../../services/hapticBridge';
import { HabitGapStrip } from '../../habits/HabitGapStrip';
import { edgeChoice } from './habitChoiceConflict';
import { CHOICE, CHOICE_OFF, CHOICE_ON } from './formControls';
import { MagnetRangePicker } from './MagnetRangePicker';
import { CALM_REVEAL_EASE, useCalmDialReveal } from './useCalmDialReveal';
import type { MagnetPeriodOption } from './useHabitMagnets';
import { TimeRange, TimeText } from '../../ui/TimeText';

const CHIP = `${CHOICE} shrink-0 px-3 lg:px-1 whitespace-nowrap`;
const SPAN = ['', 'lg:col-span-4', 'lg:col-span-3', 'lg:col-span-2', 'lg:col-span-1'];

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
  const rangeTransition = { duration: reduced ? 0 : 0.24, ease: CALM_REVEAL_EASE };
  const yOffset = reduced ? 0 : -4;
  // Centre the picked chip in the phone's sideways row, without scrolling mid-drag or scrolling the modal itself.
  useEffect(() => {
    if (isDragging) return;
    const row = rowRef.current;
    const chip = row?.querySelector('[aria-pressed="true"]');
    if (!row || !chip) return;
    const a = chip.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    // Rects are measured while the sheet is still scaled in; scrollLeft is in layout px.
    const k = row.offsetWidth / b.width || 1;
    row.scrollLeft += (a.left + a.width / 2 - b.left - b.width / 2) * k;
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
      : <>
        {shownSlot.afterNapAr ? `${shownSlot.afterNapAr} · ` : ''}
        {shownSlot.endMin > shownSlot.startMin
          ? <TimeRange from={formatMinutes12h(shownSlot.startMin, 'ar')} to={formatMinutes12h(shownSlot.endMin, 'ar')} />
          : <TimeText value={formatMinutes12h(shownSlot.startMin, 'ar')} />}
      </>;

  return (
    <div className="w-full space-y-2" dir="rtl">
      <div ref={rowRef} className="flex gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap sm:justify-center lg:grid lg:grid-cols-4" role="group" aria-label="ربط بوقت" onKeyDown={walkChips}>
        {periods.map((p) => (
          <button
            key={p.period}
            type="button"
            aria-pressed={picked === p.period}
            onClick={() => picked !== p.period && pick(p.period)}
            className={`${CHIP} ${picked === p.period ? CHOICE_ON : CHOICE_OFF}`}
          >
            <span>{p.labelAr}</span>
          </button>
        ))}
        <button type="button" aria-pressed={anyFree} onClick={onAnyFree} className={`${CHIP} ${SPAN[(periods.length % 4) + 1]} ${anyFree ? CHOICE_ON : CHOICE_OFF}`}>
          أي وقت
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

      {/* One steady row: the link strip, or the hint that says how to get it. */}
      <div className="flex min-h-12 items-center justify-center">
        <AnimatePresence initial={false} mode="wait">
          {shownMagnet ? (
            <m.div key="strip" className="w-full min-w-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={rangeTransition}>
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
                onDetach={onDetach}
              />
            </m.div>
          ) : (
            <m.p key="hint" className="text-center text-[13px] text-[var(--text-muted)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={rangeTransition}>
              {anyFree ? 'اختر وقتًا لربط العادة به' : 'اسحب المؤشر ناحية وقت ثابت ليلتصق به'}
            </m.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
