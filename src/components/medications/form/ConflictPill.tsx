import { FormSection } from './FormSection';
import React, { useState } from 'react';
import { PRAYER_DURATION_LABELS_AR } from '../../../engines/prayer/prayerWindows';
import { GlassButton } from '../../ui/GlassButton';
import { TimeText } from '../../ui/TimeText';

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
          className={`dr-press min-h-[44px] min-w-[44px] rounded-xl border px-3 dr-phone-body text-sm cursor-pointer focus-visible:outline focus-visible:outline-2 disabled:opacity-50 ${side === primary
            ? 'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/15 font-semibold text-[var(--dr-ink-on-wash)]'
            : 'border-hairline bg-[var(--bg-surface)] text-ink'}`}
        >
          {prayerSideLabel(prayer, side)} <TimeText className="font-mono-tabular" value={options[side].time} />
        </button>
      ))}
    </div>
  );
}

export interface MedConflict {
  id: string;
  kind: 'soft' | 'locked';
  message: string;
  /** 12h time of the dose, shown before the message. */
  at?: string;
  /** Button text before the suggested time. */
  action?: string;
  /** Suggested 12h time to move to (optional). */
  suggestion?: string;
  prayerChoices?: PrayerChoices;
}

const digits = (text: string) => text.split(/(\d+)/).map((part, i) => (i % 2 ? <bdi key={i} dir="ltr">{part}</bdi> : part));

export interface ConflictPillProps {
  conflicts: ReadonlyArray<MedConflict>;
  onApply: (conflictId: string, side?: PrayerSide) => void;
  onAskGemini: () => void;
  className?: string;
}

/** One-line pill merging soft + locked conflicts; tap to expand details. */
export function ConflictPill({ conflicts, onApply, onAskGemini, className = '' }: ConflictPillProps): React.ReactElement {
  return (
    <FormSection show={conflicts.length > 0} view={conflicts.some(c => c.kind === 'locked') ? 'locked' : 'soft'}
      size={conflicts.map(c => `${c.id}${c.message}`).join('|')}>
      {conflicts.length > 0 && <ConflictDetails conflicts={conflicts} onApply={onApply} onAskGemini={onAskGemini} className={className} />}
    </FormSection>
  );
}

function ConflictDetails({ conflicts, onApply, onAskGemini, className }: ConflictPillProps) {
  const [open, setOpen] = useState(false);
  const locked = conflicts.some((c) => c.kind === 'locked');
  const tone = locked
    ? 'border-rose-400/40 text-rose-300 sun:border-rose-700/50 sun:text-rose-800'
    : 'border-amber-400/40 text-amber-300 sun:border-amber-700/50 sun:text-amber-900';
  const first = conflicts[0];
  const extra = conflicts.length - 1;
  return (
    <div className={`flex flex-col gap-2 ${className ?? ''}`.trim()}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`dr-press flex min-h-[44px] w-full items-center gap-2 rounded-xl border bg-[var(--bg-surface)] px-4 text-start dr-phone-body text-sm cursor-pointer ${tone}`}
      >
        <span className="min-w-0 flex-1 truncate">{first.at && <><TimeText value={first.at} /> </>}{first.message}</span>
        {extra > 0 && <bdi dir="ltr" className="shrink-0 dr-phone-meta text-xs tabular-nums">+{extra}</bdi>}
      </button>
      {conflicts.map(({ id, prayerChoices }) => prayerChoices && (
        <PrayerEdgeChoices key={id} {...prayerChoices} onChoose={(side) => onApply(id, side)} />
      ))}
      {conflicts.map((c) => c.kind === 'locked' && !c.prayerChoices && (c.suggestion || c.action) && (
        <GlassButton key={c.id} size="sm" variant="pill-active" className="self-start" onClick={() => onApply(c.id)}>
          {c.action ?? 'انقل إلى'}{c.suggestion && <TimeText value={c.suggestion} />}
        </GlassButton>
      ))}
      <FormSection show={open}>
        <ul className="flex flex-col gap-2 rounded-2xl border border-hairline bg-[var(--bg-surface)] p-3 text-ink">
          {conflicts.map((c) => (
            <li key={c.id} className="flex flex-col gap-2">
              <p className="dr-phone-body text-sm">{c.at && <><TimeText value={c.at} /> </>}{digits(c.message)}</p>
              {c.kind === 'soft' && c.suggestion !== undefined && (
                <GlassButton size="sm" onClick={() => onApply(c.id)}>
                  انقل إلى <TimeText value={c.suggestion} />
                </GlassButton>
              )}
            </li>
          ))}
          <GlassButton size="sm" onClick={onAskGemini}>اسأل <bdi dir="ltr">Gemini</bdi></GlassButton>
        </ul>
      </FormSection>
    </div>
  );
}
