import React from 'react';

const RADIUS = 92;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Sixty ticks inside the ring, a longer one every five. */
const TICKS = Array.from({ length: 60 }, (_, i) => {
  const a = (i * Math.PI) / 30, major = i % 5 === 0, from = 80, to = major ? 74 : 77;
  return { major, x1: 100 + from * Math.cos(a), y1: 100 + from * Math.sin(a), x2: 100 + to * Math.cos(a), y2: 100 + to * Math.sin(a) };
});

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
    <div className="mb-3 mt-2 flex flex-col items-center">
      <div className="relative size-[200px] flex items-center justify-center">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r={RADIUS} fill="var(--dr-well)" stroke={accent} strokeOpacity="0.42" strokeWidth="10" />
          {TICKS.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke="var(--text-muted)" strokeWidth={t.major ? 1.5 : 1} strokeOpacity={t.major ? 1 : 0.45} />
          ))}
          <circle
            cx="100" cy="100" r={RADIUS} fill="none" stroke={accent} strokeWidth="10"
            strokeLinecap="round" strokeDasharray={CIRCUMFERENCE} strokeDashoffset={dashOffset}
            className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[13px] font-bold" style={{ color: accent }}>
            {isFocus ? 'تركيز' : 'استراحة'}
          </span>
          <span data-countdown="" className="font-digits text-[32px] font-bold leading-10 text-ink">
            <bdi dir="ltr">{String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}</bdi>
          </span>
          <span className="font-mono-tabular text-xs text-[var(--dr-ink-soft)]">
            الدورات المكتملة: <bdi dir="ltr">{completedCycles}</bdi>
          </span>
        </div>
      </div>
    </div>
  );
};
