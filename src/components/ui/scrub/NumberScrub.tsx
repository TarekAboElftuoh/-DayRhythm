import React, { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { parseTyped, stepBy } from './scrubMath';
import { SCRUB_BORDER } from './tokens';

const HOLD_DELAY_MS = 400;
const REPEAT_MS = 80;
const BTN_CLS = 'h-full w-8 shrink-0 touch-manipulation select-none text-lg text-zinc-400 hover:text-white active:bg-white/10 [html.theme-sun_&]:text-zinc-600 [html.theme-sun_&]:hover:text-zinc-950 [html.theme-sun_&]:active:bg-black/10 disabled:opacity-30 cursor-pointer';

/** Numeric stepper: tap ±1 step, hold to repeat, tap the number to type it. */
export const NumberScrub: React.FC<{
  value: number; min: number; max: number; step?: number;
  unit?: string; label?: string; onChange: (n: number) => void;
  /** Pencil beside the number: it can be typed directly. */
  typedHint?: boolean;
}> = ({ value, min, max, step = 1, unit = '', label, onChange, typedHint }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  // Latest props for the repeat timer, which outlives the render that started it.
  const live = useRef({ value, onChange });
  live.current = { value, onChange };

  const set = (next: number) => {
    if (next === live.current.value) return false;
    live.current.onChange(next);
    live.current.value = next;
    return true;
  };
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);

  const start = (dir: 1 | -1) => {
    stop();
    const repeat = (delay: number) => {
      if (!set(stepBy(live.current.value, dir, min, max, step))) return;
      timer.current = window.setTimeout(() => repeat(REPEAT_MS), delay);
    };
    repeat(HOLD_DELAY_MS);
  };

  const commit = () => {
    const n = draft === null || cancelled.current ? null : parseTyped(draft, min, max, step);
    if (n !== null) set(n);
    setDraft(null);
  };

  const button = (dir: 1 | -1) => (
    <button
      type="button"
      aria-label={`${dir > 0 ? 'زيادة' : 'إنقاص'} ${label ?? ''}`.trim()}
      disabled={dir > 0 ? value >= max : value <= min}
      className={BTN_CLS}
      onPointerDown={(e) => { if (e.button === 0) start(dir); }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onBlur={stop}
      onContextMenu={(e) => e.preventDefault()}
      // Keyboard activation only (detail 0); pointer presses are handled above.
      onClick={(e) => { if (e.detail === 0) set(stepBy(value, dir, min, max, step)); }}
    >
      {dir > 0 ? '+' : '−'}
    </button>
  );

  return (
    <div dir="ltr" role="group" aria-label={label} className={`flex h-11 items-center overflow-hidden rounded-full bg-black ${SCRUB_BORDER} [html.theme-sun_&]:bg-white [html.theme-sun_&]:border-black/15`}>
      {button(-1)}
      {draft === null ? (
        <button
          type="button"
          aria-label={`${label ?? ''} ${value} ${unit}`.trim()}
          onClick={() => { cancelled.current = false; setDraft(String(value)); }}
          className="h-full min-w-0 flex-1 font-mono-tabular text-sm font-bold text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0a6650] cursor-text"
        >
          <span dir="rtl">{value}{unit && <span className="ms-1 text-[10px] font-medium text-zinc-500 [html.theme-sun_&]:text-zinc-600">{unit}</span>}</span>
          {typedHint && <Pencil aria-hidden="true" strokeWidth={1.75} className="ms-1.5 inline h-3 w-3 text-zinc-500 [html.theme-sun_&]:text-zinc-600" />}
        </button>
      ) : (
        <input
          autoFocus
          type="text"
          // iOS "numeric" has no decimal key; half steps need "decimal".
          inputMode={Number.isInteger(step) ? 'numeric' : 'decimal'}
          aria-label={label}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            cancelled.current = e.key === 'Escape';
            e.currentTarget.blur();
          }}
          className="h-full w-full min-w-0 flex-1 bg-transparent text-center font-mono-tabular text-sm font-bold text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0a6650] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#7FFFD4]"
        />
      )}
      {button(1)}
    </div>
  );
};
