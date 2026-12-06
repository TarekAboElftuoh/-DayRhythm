import React, { useEffect, useRef, useState } from 'react';

interface SyncPulseDotProps {
  /** Monotonically incremented on each completed cloud save/sync. */
  pulseSeq: number;
  /** Adapts accent contrast for Sun light theme (#eef1f4). */
  sunMode?: boolean;
}

const COOLDOWN_MS = 1200;

/**
 * Ultra-minimalist 7px cloud-sync pulse indicator with trailing cooldown coalescing.
 * Rapid triggers extend the active breathing window without remounting or restarting keyframes.
 */
export const SyncPulseDot: React.FC<SyncPulseDotProps> = ({ pulseSeq, sunMode = false }) => {
  const [active, setActive] = useState(false);
  const timerRef = useRef<number | null>(null);
  const accent = sunMode ? '#0D9488' : '#7FFFD4';

  useEffect(() => {
    if (pulseSeq <= 0) return;
    setActive(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setActive(false);
    }, COOLDOWN_MS);
  }, [pulseSeq]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const playState = active ? 'running' : 'paused';

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex h-2 w-2 shrink-0 items-center justify-center pointer-events-none select-none transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,transform] ${
        active ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.85]'
      }`}
    >
      <span
        className="animate-sync-breathe-halo absolute inset-[-5px] rounded-full will-change-transform"
        style={{
          background: `radial-gradient(circle, ${accent} 0%, transparent 72%)`,
          animationPlayState: playState,
        }}
      />
      <span
        className="animate-sync-breathe-ring absolute inset-0 rounded-full border will-change-transform"
        style={{
          borderColor: accent,
          animationPlayState: playState,
        }}
      />
      <span
        className="animate-sync-breathe-core relative h-[7px] w-[7px] rounded-full will-change-transform"
        style={{
          backgroundColor: accent,
          animationPlayState: playState,
        }}
      />
    </span>
  );
};
