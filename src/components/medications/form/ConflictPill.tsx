import React, { useState } from 'react';
import { PRAYER_DURATION_LABELS_AR } from '../../../engines/prayer/prayerWindows';
import { GlassButton } from '../../ui/GlassButton';

export type PrayerSide = 'before' | 'after';
export type PrayerRef = Exclude<keyof typeof PRAYER_DURATION_LABELS_AR, 'jumuah'>;
type PrayerChoices = {
  prayer: PrayerRef;
  primary: PrayerSide;
  options: Record<PrayerSide, { time: string; disabled?: boolean }>;
};

const SIDES: readonly PrayerSide[] = ['before', 'after'];

export function prayerSideLabel(prayer: PrayerRef, side: PrayerSide) {
  return `${side === 'before' ? 'قبل' : 'بعد'} ${PRAYER_DURATION_LABELS_AR[prayer]}`;
}

export function PrayerEdgeChoices({ prayer, primary, options, onChoose }: PrayerChoices & {
  onChoose: (side: PrayerSide) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2 [letter-spacing:0]" role="group" aria-label={PRAYER_DURATION_LABELS_AR[prayer]}>
      {SIDES.map((side) => (
        <button
          key={side}
          type="button"
          disabled={options[side].disabled}
          onClick={() => onChoose(side)}
          className={`min-h-[44px] min-w-[44px] rounded-xl border px-3 text-sm transition-colors focus-visible:outline focus-visible:outline-2 disabled:opacity-50 ${side === primary
            ? 'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/10 font-semibold text-[var(--dr-aqua)] [html.theme-sun_&]:border-[#0a6650]/60 [html.theme-sun_&]:bg-[#0a6650]/10 [html.theme-sun_&]:text-[#0a6650]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'}`}
        >
          {prayerSideLabel(prayer, side)} <bdi dir="ltr" className="font-mono-tabular">{options[side].time}</bdi>
        </button>
      ))}
    </div>
  );
}

export interface MedConflict {
  id: string;
  kind: 'soft' | 'locked';
  message: string;
  /** Suggested 12h time to move to (optional). */
  suggestion?: string;
  prayerChoices?: PrayerChoices;
}

export interface ConflictPillProps {
  conflicts: ReadonlyArray<MedConflict>;
  onApply: (conflictId: string, side?: PrayerSide) => void;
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
      {conflicts.map(({ id, prayerChoices }) => prayerChoices && (
        <PrayerEdgeChoices key={id} {...prayerChoices} onChoose={(side) => onApply(id, side)} />
      ))}
      {open && (
        <ul className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-[var(--bg-surface)] p-3 text-[var(--text-primary)] [html.theme-sun_&]:border-black/10">
          {conflicts.map((c) => (
            <li key={c.id} className="flex flex-col gap-2">
              <p className="text-sm">{c.message}</p>
              {c.suggestion !== undefined && (
                <GlassButton size="sm" variant="primary" onClick={() => onApply(c.id)}>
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
