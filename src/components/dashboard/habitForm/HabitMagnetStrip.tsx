import React, { useEffect, useRef } from 'react';
import { m as motion } from 'framer-motion';
import type { DynamicHabitAnchor, HabitMagnet, HabitMagnetPeriod } from '../../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../../engines/lifeRhythmEngine';
import { isSunAnchor, type SunAnchor } from '../../../engines/rhythm/sunAnchors';
import { haptic } from '../../../services/hapticBridge';
import { FluentEmoji } from '../../FluentEmoji';
import type { MagnetPeriodOption } from './useHabitMagnets';

const OFFSET_STEP = 5;
const OFFSET_MAX = 60;
const CHIP = 'shrink-0 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border cursor-pointer text-xs font-bold transition-[transform,opacity] duration-[190ms] active:scale-95';
const ON = 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]';
const OFF = 'border-white/10 bg-black text-zinc-400';
const ENTER = { initial: { opacity: 0, y: -4 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.19, ease: 'easeOut' as const } };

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
  anchor: DynamicHabitAnchor;
  fixed: boolean;
  anyFree: boolean;
  blockedReason: (period: HabitMagnetPeriod, edge: HabitMagnet['edge']) => string | null;
  onLink: (magnet: HabitMagnet) => void;
  onWithSun: (anchor: SunAnchor) => void;
  onDetach: () => void;
  onAnyFree: () => void;
}

/** Period chips, then قبل / بعد (/ معها), then the gap and detach controls. */
export const HabitMagnetStrip: React.FC<HabitMagnetStripProps> = ({
  periods, magnet, anchor, fixed, anyFree, blockedReason, onLink, onWithSun, onDetach, onAnyFree,
}) => {
  const withSunPeriod = !magnet && !fixed && isSunAnchor(anchor) ? anchor : null;
  const picked: HabitMagnetPeriod | null = magnet?.period ?? withSunPeriod;
  const offset = magnet?.offsetMin ?? 0;
  const rowRef = useRef<HTMLDivElement>(null);
  // Keep the picked chip visible in the phone's sideways row, without scrolling the modal itself.
  useEffect(() => {
    const row = rowRef.current;
    const chip = row?.querySelector('[aria-pressed="true"]');
    if (!row || !chip) return;
    const a = chip.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    if (a.left < b.left) row.scrollLeft += a.left - b.left;
    else if (a.right > b.right) row.scrollLeft += a.right - b.right;
  }, [picked, anyFree]);
  const edges = (['before', 'after'] as const).map((edge) => ({
    edge,
    labelAr: edge === 'before' ? 'قبل' : 'بعد',
    reason: picked ? blockedReason(picked, edge) : null,
  }));

  const link = (next: HabitMagnet) => {
    onLink(next);
    haptic('click');
  };
  const setOffset = (value: number) => {
    if (!magnet) return;
    onLink({ period: magnet.period, edge: magnet.edge, ...(value > 0 ? { offsetMin: value } : {}) });
    haptic('tick');
  };

  return (
    <div className="w-full space-y-2" dir="rtl">
      <div ref={rowRef} className="flex gap-1.5 overflow-x-auto sm:flex-wrap sm:justify-center py-0.5" role="group" aria-label="ربط بوقت" onKeyDown={walkChips}>
        {periods.map((p) => (
          <button
            key={p.period}
            type="button"
            aria-pressed={picked === p.period}
            onClick={() => picked !== p.period && link({ period: p.period, edge: 'after' })}
            className={`${CHIP} flex flex-col items-center justify-center leading-tight ${picked === p.period ? ON : OFF}`}
          >
            <span>{p.labelAr}</span>
            <span className="text-[10px] font-medium text-zinc-500 whitespace-nowrap">{p.rangeAr}</span>
          </button>
        ))}
        <button type="button" aria-pressed={anyFree} onClick={onAnyFree} className={`${CHIP} inline-flex items-center gap-1.5 ${anyFree ? ON : OFF}`}>
          <FluentEmoji emoji={DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].emoji} size={14} />
          {DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].labelAr}
        </button>
      </div>

      {picked && (
        <motion.div key="edges" {...ENTER} className="flex justify-center gap-1.5" role="group" aria-label="قبل أو بعد">
          {edges.map((e) => (
            <button
              key={e.edge}
              type="button"
              aria-pressed={magnet?.edge === e.edge}
              onClick={() => link({ period: picked, edge: e.edge, ...(offset > 0 ? { offsetMin: offset } : {}) })}
              className={`${CHIP} min-w-[72px] ${magnet?.edge === e.edge ? ON : OFF} ${e.reason ? 'opacity-50' : ''}`}
            >
              {e.labelAr}
            </button>
          ))}
          {picked.startsWith('sun-') && (
            <button
              type="button"
              aria-pressed={withSunPeriod !== null}
              onClick={() => onWithSun(picked as SunAnchor)}
              className={`${CHIP} min-w-[72px] ${withSunPeriod ? ON : OFF}`}
            >
              معها
            </button>
          )}
        </motion.div>
      )}

      {edges.map((e) =>
        e.reason ? (
          <p key={e.edge} className="text-center text-[11px] text-[var(--dr-warning)]">
            «{e.labelAr}» لا يتسع: {e.reason}
          </p>
        ) : null
      )}

      {magnet && (
        <motion.div key="gap" {...ENTER} className="flex items-center justify-center gap-2 text-xs text-zinc-400">
          <span>المسافة</span>
          <button type="button" aria-label="مسافة أقل" disabled={offset <= 0} onClick={() => setOffset(offset - OFFSET_STEP)} className={`${CHIP} ${OFF} w-11 sm:w-9 text-base disabled:opacity-40`}>−</button>
          <span className="font-mono-tabular font-bold text-white min-w-[36px] text-center" aria-live="polite">{offset} د</span>
          <button type="button" aria-label="مسافة أكبر" disabled={offset >= OFFSET_MAX} onClick={() => setOffset(offset + OFFSET_STEP)} className={`${CHIP} ${OFF} w-11 sm:w-9 text-base disabled:opacity-40`}>+</button>
          <button type="button" onClick={onDetach} className={`${CHIP} ${OFF} ms-2`}>فك الربط</button>
        </motion.div>
      )}
    </div>
  );
};
