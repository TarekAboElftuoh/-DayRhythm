import React from 'react';
import { m } from 'framer-motion';
import { ScrubTrack } from './ui/scrub/ScrubTrack';
import { haptic } from '../services/hapticBridge';

/** The one charge-limit control (80–100), shared by the Phone and Desktop tabs. */
export const ChargeLimitControl: React.FC<{
  value: number;
  onChange: (pct: number) => void;
  /** Unique per placement so the active pill doesn't animate across tabs. */
  layoutId: string;
}> = ({ value, onChange, layoutId }) => {
  const clamped = Math.max(80, Math.min(100, value));
  return (
    <div className="space-y-3">
      <div className="relative flex items-center py-1">
        <ScrubTrack
          value={Math.round(clamped / 5) * 5} min={80} max={100} step={5}
          onChange={(pct) => { haptic('tick'); onChange(pct); }}
          aria-label="حد الشحن"
          className="relative h-8 w-full rounded-full"
        >
          <span
            className="pointer-events-none absolute inset-y-0 start-0 rounded-full bg-[var(--dr-aqua)]/25"
            style={{ width: `${((clamped - 80) / 20) * 100}%` }}
          />
        </ScrubTrack>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {[80, 85, 90, 95, 100].map((pct) => {
          const active = value === pct;
          return (
            <button
              key={pct}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(pct)}
              className={`relative min-h-[44px] px-1.5 rounded-xl border font-mono-tabular text-xs font-bold transition-colors cursor-pointer select-none ${
                active
                  ? 'border-[#7FFFD4]/45 text-[var(--dr-aqua)]'
                  : 'border-white/[0.06] bg-[var(--bg-card)] text-zinc-300 hover:border-white/20'
              }`}
            >
              {active && (
                <m.span
                  layoutId={layoutId}
                  transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                  className="absolute inset-0 rounded-xl bg-[#7FFFD4]/12"
                />
              )}
              <span className="relative z-10">{pct}%</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
