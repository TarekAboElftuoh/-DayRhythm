import React from 'react';

export type MedBadgeState = 'due' | 'taken' | 'skipped' | 'upcoming' | 'low-stock';

const TONE: Record<MedBadgeState, string> = {
  due: 'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]',
  taken: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
  skipped: 'border-hairline bg-ink/5 text-[var(--text-muted)]',
  upcoming: 'border-hairline bg-[var(--bg-surface)] text-ink',
  'low-stock': 'border-amber-400/50 bg-amber-400/10 text-amber-300 sun:text-amber-800',
};

export interface MedBadgeProps {
  name: string;
  state: MedBadgeState;
  className?: string;
}

/** 44px state-tone monogram. Color encodes state only. */
export function MedBadge({ name, state, className = '' }: MedBadgeProps): React.ReactElement {
  const letter = Array.from(name.trim())[0] ?? '؟';
  return (
    <span
      aria-hidden="true"
      data-state={state}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-lg font-bold ${TONE[state]} ${className}`.trim()}
    >
      {letter}
    </span>
  );
}
