import React from 'react';

export interface AdherenceRingProps {
  /** 0..100 */
  pct: number;
  className?: string;
}

const SIZE = 28;
const STROKE = 3;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

/** Compact 28px adherence ring with percent label. */
export function AdherenceRing({ pct, className = '' }: AdherenceRingProps): React.ReactElement {
  const safe = Math.min(100, Math.max(0, Math.round(pct)));
  const tone = safe >= 80 ? '#7FFFD4' : safe >= 50 ? '#fbbf24' : '#fb7185';
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`.trim()} role="img" aria-label={`الالتزام ${safe}%`}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className="-rotate-90">
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={STROKE} />
        <circle
          cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={tone} strokeWidth={STROKE}
          strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - safe / 100)}
        />
      </svg>
      <span className="text-xs font-semibold tabular-nums"><bdi dir="ltr">{safe}%</bdi></span>
    </span>
  );
}
