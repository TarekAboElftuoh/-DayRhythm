import React from 'react';

const RADIUS = 86;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Countdown ring with the remaining time and completed cycles. */
export const PomodoroDial: React.FC<{
  remainingSeconds: number;
  totalSeconds: number;
  isFocus: boolean;
  accent: string;
  completedCycles: number;
}> = ({ remainingSeconds, totalSeconds, isFocus, accent, completedCycles }) => {
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const progress = totalSeconds > 0 ? 1 - remainingSeconds / totalSeconds : 0;
  const dashOffset = CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, progress)));

  return (
    <div className="my-3 flex flex-col items-center">
      <div className="relative w-44 h-44 flex items-center justify-center">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--border-subtle)" strokeWidth="10" />
          <circle
            cx="100" cy="100" r={RADIUS} fill="none" stroke={accent} strokeWidth="10"
            strokeLinecap="round" strokeDasharray={CIRCUMFERENCE} strokeDashoffset={dashOffset}
            className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="dr-phone-meta text-xs font-semibold mb-1" style={{ color: accent }}>
            {isFocus ? 'تركيز' : 'استراحة'}
          </span>
          <span className="font-mono-tabular dr-phone-title text-4xl font-semibold text-[var(--text-primary)]">
            <bdi dir="ltr">{String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}</bdi>
          </span>
          <span className="font-mono-tabular dr-phone-meta text-xs text-[var(--text-muted)] mt-1">
            الدورات المكتملة: <bdi dir="ltr">{completedCycles}</bdi>
          </span>
        </div>
      </div>
    </div>
  );
};
