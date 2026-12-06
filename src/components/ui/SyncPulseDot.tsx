import React from 'react';

interface SyncPulseDotProps {
  /** Monotonically incremented on each completed cloud save/sync. */
  pulseSeq: number;
  /** Adapts accent contrast for Sun light theme (#eef1f4). */
  sunMode?: boolean;
}

/**
 * Ultra-minimalist 7px cloud-sync pulse indicator.
 * Invisible when idle; emits a GPU-composited 2-beat ripple (~1.35s) on each sync.
 */
export const SyncPulseDot: React.FC<SyncPulseDotProps> = ({ pulseSeq, sunMode = false }) => {
  const accent = sunMode ? '#0D9488' : '#7FFFD4';

  return (
    <span
      aria-hidden="true"
      className="relative inline-flex h-2 w-2 shrink-0 items-center justify-center pointer-events-none select-none"
    >
      {pulseSeq > 0 && (
        <span key={pulseSeq} className="relative inline-flex h-2 w-2 items-center justify-center">
          <span
            className="animate-sync-pulse-glow absolute inset-[-4px] rounded-full opacity-0 will-change-transform"
            style={{
              background: `radial-gradient(circle, ${accent} 0%, transparent 70%)`,
            }}
          />
          <span
            className="animate-sync-pulse-ring absolute inset-0 rounded-full border opacity-0 will-change-transform"
            style={{ borderColor: accent }}
          />
          <span
            className="animate-sync-pulse-core relative h-[7px] w-[7px] rounded-full opacity-0 will-change-transform"
            style={{ backgroundColor: accent }}
          />
        </span>
      )}
    </span>
  );
};
