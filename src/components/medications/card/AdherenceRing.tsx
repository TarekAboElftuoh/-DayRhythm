import React from 'react';
import { Check } from 'lucide-react';

export interface AdherenceRingProps {
  taken: number;
  due: number;
  className?: string;
}

const SIZE = 24;
const STROKE = 2.5;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

/** Minimalist today-dose adherence ring with fraction pill. */
export function AdherenceRing({ taken, due, className = '' }: AdherenceRingProps): React.ReactElement {
  const safeDue = Math.max(0, due);
  const safeTaken = Math.max(0, taken);
  const isComplete = safeDue > 0 && safeTaken >= safeDue;
  const ratio = isComplete ? 1 : safeDue > 0 ? Math.min(1, safeTaken / safeDue) : 0;
  const dashOffset = C * (1 - ratio);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 ${
        isComplete
          ? 'bg-[var(--dr-aqua)]/12 [html.theme-sun_&]:bg-[#0d9488]/12'
          : 'bg-white/5 [html.theme-sun_&]:bg-black/5'
      } ${className}`.trim()}
      role="img"
      aria-label={`جرعات اليوم ${safeTaken} من ${safeDue}`}
    >
      <span className="relative inline-flex items-center justify-center shrink-0" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className="-rotate-90">
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            strokeWidth={STROKE}
            className="stroke-[rgba(255,255,255,0.12)] [html.theme-sun_&]:stroke-[rgba(0,0,0,0.10)]"
          />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={dashOffset}
            className="stroke-[var(--dr-aqua)] [html.theme-sun_&]:stroke-[#0d9488] transition-[stroke-dashoffset] duration-200 ease-out"
          />
        </svg>
        {isComplete && (
          <Check
            strokeWidth={2.5}
            className="absolute w-3 h-3 text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0d9488]"
            aria-hidden="true"
          />
        )}
      </span>
      <bdi dir="ltr" className="text-xs font-semibold tabular-nums text-zinc-200 [html.theme-sun_&]:text-zinc-800">
        {safeTaken}/{safeDue}
      </bdi>
    </span>
  );
}
