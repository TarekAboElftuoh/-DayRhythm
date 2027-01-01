import React, { useRef, useState } from 'react';
import { Unlink } from 'lucide-react';
import type { HabitMagnet } from '../../types/dayrhythm';
import type { AnchorSide } from '../../engines/rhythm/anchorMatrix';
import { clampMagnetGap, MAGNET_GAP_MAX } from '../../engines/rhythm/habitLimits';
import { keepRange } from '../../engines/rhythm/magnetRange';
import { haptic } from '../../services/hapticBridge';
import { canStartHorizontalGesture } from '../../utils/edgeGuard';
import { FluentEmoji } from '../FluentEmoji';

export const GAP_PX_PER_MIN = 4;
/** Minutes past the anchor before a drag flips sides, so a 0 gap does not flicker. */
const FLIP_MIN = 3;

export interface GapPosition { edge: AnchorSide; gap: number }

/** RTL: "قبل" sits to the right of its anchor and "بعد" to its left; dragging away grows the gap. */
export function dragGap(start: GapPosition, dxPx: number, allowed: readonly AnchorSide[]): GapPosition {
  const pos = (start.edge === 'before' ? start.gap : -start.gap) + dxPx / GAP_PX_PER_MIN;
  let edge = pos > FLIP_MIN ? 'before' : pos < -FLIP_MIN ? 'after' : start.edge;
  if (!allowed.includes(edge)) edge = start.edge;
  return { edge, gap: clampMagnetGap(Math.max(0, edge === 'before' ? pos : -pos)) };
}

export interface HabitGapStripProps {
  magnet: HabitMagnet;
  habitEmoji: string;
  habitName: string;
  anchorEmoji: string;
  anchorLabelAr: string;
  /** The live resulting time, or why there is none. */
  resultAr: React.ReactNode;
  blocked: boolean;
  /** Why a side cannot be used today; null when it can. */
  sideReason: (edge: AnchorSide) => string | null;
  onChange: (magnet: HabitMagnet) => void;
  onDetach: () => void;
}

const CHIP = 'shrink-0 min-w-0 max-w-[40%] min-h-[44px] px-2.5 rounded-xl border inline-flex items-center gap-1.5 text-[13px] font-semibold';

/** [ habit ] · · gap · · [ anchor ]: one strip for the side, the gap and the resulting time. */
export const HabitGapStrip: React.FC<HabitGapStripProps> = ({
  magnet, habitEmoji, habitName, anchorEmoji, anchorLabelAr, resultAr, blocked, sideReason, onChange, onDetach,
}) => {
  const gap = magnet.offsetMin ?? 0;
  const drag = useRef<{ x: number; start: GapPosition } | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const cancelled = useRef(false);
  const before = sideReason('before');
  const after = sideReason('after');
  // The linked side always stays usable; the other one only when it has room.
  const allowed = (['before', 'after'] as const).filter((e) => e === magnet.edge || !(e === 'before' ? before : after));
  const otherReason = magnet.edge === 'before' ? after : before;

  const apply = (next: GapPosition) => {
    if (next.edge === magnet.edge && next.gap === gap) return;
    onChange({ period: magnet.period, edge: next.edge, ...(next.gap > 0 ? { offsetMin: next.gap } : {}), ...keepRange(magnet, next.edge) });
    haptic(next.edge === magnet.edge ? 'tick' : 'click');
  };
  const commitTyped = () => {
    if (!cancelled.current && typing !== null && typing.trim()) apply({ edge: magnet.edge, gap: clampMagnetGap(typing) });
    setTyping(null);
  };

  const habit = (
    <div
      key="habit"
      role="slider"
      tabIndex={0}
      aria-label="المسافة عن المرسى"
      aria-valuemin={0}
      aria-valuemax={MAGNET_GAP_MAX}
      aria-valuenow={gap}
      aria-valuetext={`${magnet.edge === 'before' ? 'قبل' : 'بعد'} ${anchorLabelAr} بـ ${gap} دقيقة`}
      onKeyDown={(e) => {
        const dx = e.key === 'ArrowRight' ? GAP_PX_PER_MIN : e.key === 'ArrowLeft' ? -GAP_PX_PER_MIN : 0;
        if (!dx) return;
        e.preventDefault();
        // At zero a single step cannot cross the flip distance, so jump over it.
        const jump = gap === 0 && (dx > 0) !== (magnet.edge === 'before') ? FLIP_MIN + 1 : 1;
        apply(dragGap({ edge: magnet.edge, gap }, dx * jump, allowed));
      }}
      className={`${CHIP} dr-press cursor-grab dr-chosen text-[var(--dr-ink-on-wash)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)]`}
    >
      <FluentEmoji emoji={habitEmoji} size={14} />
      <span className="truncate">{habitName}</span>
    </div>
  );
  const anchor = (
    <div key="anchor" className={`${CHIP} border-hairline bg-well text-ink`}>
      <FluentEmoji emoji={anchorEmoji} size={14} />
      <span className="truncate">{anchorLabelAr}</span>
    </div>
  );
  const middle = (
    <div key="gap" className="flex-1 min-w-0 flex items-center gap-1 text-[var(--text-muted)]/60">
      <span aria-hidden className="flex-1 border-t-2 border-dotted border-current" />
      {typing === null ? (
        <button
          type="button"
          data-nodrag
          aria-label="اكتب المسافة بالدقائق"
          onClick={() => setTyping(String(gap))}
          className="dr-press min-h-[44px] min-w-[44px] rounded-xl font-mono-tabular text-[13px] font-semibold text-ink cursor-text"
        >
          <bdi dir="ltr">{gap}</bdi> د
        </button>
      ) : (
        <input
          data-nodrag
          autoFocus
          inputMode="numeric"
          dir="ltr"
          aria-label="المسافة بالدقائق"
          value={typing}
          onFocus={() => { cancelled.current = false; }}
          onChange={(e) => setTyping(e.target.value.replace(/\D/g, '').slice(0, 2))}
          onBlur={commitTyped}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitTyped();
            if (e.key !== 'Escape') return;
            // Cancels the typing only: it must not reach the sheet behind.
            e.stopPropagation();
            cancelled.current = true;
            setTyping(null);
          }}
          className="w-[44px] min-h-[44px] rounded-xl border border-[var(--dr-aqua)]/50 bg-well text-center text-xs text-ink focus:outline-none"
        />
      )}
      <span aria-hidden className="flex-1 border-t-2 border-dotted border-current" />
    </div>
  );

  return (
    <div className="w-full">
      <div className="flex items-center gap-1" dir="rtl">
      <div
        className="flex min-w-0 flex-1 items-center gap-1.5 select-none"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          if (!canStartHorizontalGesture(e)) return;
          if ((e.target as HTMLElement).closest('[data-nodrag]')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, start: { edge: magnet.edge, gap } };
        }}
        onPointerMove={(e) => {
          if (drag.current) apply(dragGap(drag.current.start, e.clientX - drag.current.x, allowed));
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
      >
        {magnet.edge === 'before' ? [habit, middle, anchor] : [anchor, middle, habit]}
      </div>
      <button type="button" aria-label="فك الربط" title="فك الربط" onClick={onDetach}
        className="dr-press flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-ink">
        <Unlink className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
      </div>
      {/* The dial already shows the side and the time; a line appears only when something stops them. */}
      <p className={blocked ? 'pt-1 text-center text-xs font-semibold text-[var(--dr-warning-ink)]' : 'sr-only'} aria-live="polite">
        {magnet.edge === 'before' ? 'قبل' : 'بعد'} · {resultAr}
      </p>
      {otherReason && (
        <p className="line-clamp-2 pt-1 text-center text-xs text-[var(--text-muted)]" title={otherReason}>
          «{magnet.edge === 'before' ? 'بعد' : 'قبل'}» غير متاح: {otherReason}
        </p>
      )}
    </div>
  );
};
