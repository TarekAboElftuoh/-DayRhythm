import React, { useEffect, useRef, useState } from 'react';
import { useSyncStatus } from '../../app/stores/syncStatusStore';

interface SyncPulseDotProps {
  /** Adapts accent contrast for Sun light theme. */
  sunMode?: boolean;
}

const COOLDOWN_MS = 1200;
const FADE_SETTLE_MS = 450;

const LAYER_CENTER_STYLE: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  margin: 'auto',
  transformOrigin: 'center center',
};

/**
 * Ultra-minimalist 6px concentric cloud-sync pulse indicator with trailing cooldown.
 * Even pixel dimensions + inset:0/margin:auto eliminate subpixel drift on DPR 3.0 / RTL.
 */
export const SyncPulseDot: React.FC<SyncPulseDotProps> = ({ sunMode = false }) => {
  /** Goes up on each completed cloud save/sync. */
  const pulseSeq = useSyncStatus((s) => s.syncPulseSeq);
  const [active, setActive] = useState(false);
  const [breathing, setBreathing] = useState(false);
  const cooldownRef = useRef<number | null>(null);
  const settleRef = useRef<number | null>(null);
  const accent = sunMode ? '#0B6E58' : '#7FFFD4';

  useEffect(() => {
    if (pulseSeq <= 0) return;

    if (settleRef.current !== null) {
      window.clearTimeout(settleRef.current);
      settleRef.current = null;
    }
    setActive(true);
    setBreathing(true);

    if (cooldownRef.current !== null) {
      window.clearTimeout(cooldownRef.current);
    }
    cooldownRef.current = window.setTimeout(() => {
      cooldownRef.current = null;
      setActive(false);
      settleRef.current = window.setTimeout(() => {
        settleRef.current = null;
        setBreathing(false);
      }, FADE_SETTLE_MS);
    }, COOLDOWN_MS);
  }, [pulseSeq]);

  useEffect(() => {
    return () => {
      if (cooldownRef.current !== null) window.clearTimeout(cooldownRef.current);
      if (settleRef.current !== null) window.clearTimeout(settleRef.current);
    };
  }, []);

  return (
    <span
      aria-hidden="true"
      style={{ transformOrigin: 'center center' }}
      className={`relative inline-block h-4 w-4 shrink-0 pointer-events-none select-none transition-[opacity,scale] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,scale] ${
        active ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.85]'
      }`}
    >
      <span
        className={`h-4 w-4 rounded-full will-change-transform ${breathing ? 'animate-sync-breathe-halo' : ''}`}
        style={{
          ...LAYER_CENTER_STYLE,
          background: `radial-gradient(circle, ${accent} 0%, transparent 72%)`,
        }}
      />
      <span
        className={`h-2 w-2 rounded-full border will-change-transform ${breathing ? 'animate-sync-breathe-ring' : ''}`}
        style={{
          ...LAYER_CENTER_STYLE,
          borderColor: accent,
        }}
      />
      <span
        className={`h-[6px] w-[6px] rounded-full will-change-transform ${breathing ? 'animate-sync-breathe-core' : ''}`}
        style={{
          ...LAYER_CENTER_STYLE,
          backgroundColor: accent,
        }}
      />
    </span>
  );
};
