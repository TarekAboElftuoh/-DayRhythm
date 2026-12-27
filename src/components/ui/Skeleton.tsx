import React from 'react';

/**
 * Card-shaped loading placeholder. Uses the existing subtle border/card tokens
 * and a gentle pulse (disabled for reduced-motion users via motion-safe).
 */
export const Skeleton: React.FC<{ className?: string; lines?: number }> = ({ className = '', lines = 3 }) => (
  <div
    aria-hidden="true"
    className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 sm:p-5 space-y-3 motion-safe:animate-pulse ${className}`}
  >
    {Array.from({ length: lines }, (_, i) => (
      <div
        key={i}
        className={`rounded-xl bg-[var(--border-subtle)] ${i === 0 ? 'h-4 w-1/3' : `h-3 ${i === lines - 1 ? 'w-1/2' : 'w-2/3'}`}`}
      />
    ))}
  </div>
);
