import React, { useState } from 'react';
import { GlassButton } from '../../ui/GlassButton';

export interface MedConflict {
  id: string;
  kind: 'soft' | 'locked';
  message: string;
  /** Suggested 12h time to move to (optional). */
  suggestion?: string;
}

export interface ConflictPillProps {
  conflicts: ReadonlyArray<MedConflict>;
  onApply: (conflictId: string, suggestion: string) => void;
  onAskGemini: () => void;
  className?: string;
}

/** One-line pill merging soft + locked conflicts; tap to expand details. */
export function ConflictPill({ conflicts, onApply, onAskGemini, className = '' }: ConflictPillProps): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  if (conflicts.length === 0) return null;
  const locked = conflicts.some((c) => c.kind === 'locked');
  const tone = locked
    ? 'border-rose-400/40 text-rose-300 [html.theme-sun_&]:border-rose-700/50 [html.theme-sun_&]:text-rose-800'
    : 'border-amber-400/40 text-amber-300 [html.theme-sun_&]:border-amber-700/50 [html.theme-sun_&]:text-amber-900';
  const first = conflicts[0];
  const extra = conflicts.length - 1;
  return (
    <div className={`flex flex-col gap-2 ${className}`.trim()}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex min-h-[44px] w-full items-center gap-2 rounded-full border bg-[var(--bg-surface)] px-4 text-start text-sm transition-colors duration-150 ${tone}`}
      >
        <span className="min-w-0 flex-1 truncate">{first.message}</span>
        {extra > 0 && <bdi dir="ltr" className="shrink-0 text-xs">+{extra}</bdi>}
      </button>
      {open && (
        <ul className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-[var(--bg-surface)] p-3 text-zinc-200 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:text-zinc-900">
          {conflicts.map((c) => (
            <li key={c.id} className="flex flex-col gap-2">
              <p className="text-sm">{c.message}</p>
              {c.suggestion !== undefined && (
                <GlassButton size="sm" variant="primary" onClick={() => onApply(c.id, c.suggestion ?? '')}>
                  ← <bdi dir="ltr">{c.suggestion}</bdi>
                </GlassButton>
              )}
            </li>
          ))}
          <GlassButton size="sm" onClick={onAskGemini}>اسأل Gemini</GlassButton>
        </ul>
      )}
    </div>
  );
}
