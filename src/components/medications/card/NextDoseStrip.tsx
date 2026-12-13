import React, { useState } from 'react';
import { GlassButton } from '../../ui/GlassButton';
import { MedBadge, type MedBadgeState } from './MedBadge';

export interface NextDose {
  id: string;
  name: string;
  /** Pre-formatted 12h time. */
  timeLabel: string;
  /** Minutes until dose (<=0 = due). */
  minutesUntil: number;
  fastingShifted?: boolean;
}

export interface NextDoseStripProps {
  /** Doses sharing the same minute; first shown, rest cycled via +N chip. */
  doses: ReadonlyArray<NextDose>;
  onTake: (id: string) => void;
  className?: string;
}

function countdown(min: number): string {
  if (min <= 0) return 'الآن';
  if (min < 60) return `بعد ${min} د`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `بعد ${h} س ${m} د` : `بعد ${h} س`;
}

/** 72px flat next-dose strip. "Later" is session-only (no persistence). */
export function NextDoseStrip({ doses, onTake, className = '' }: NextDoseStripProps): React.ReactElement | null {
  const [cycle, setCycle] = useState(0);
  const [snoozed, setSnoozed] = useState<ReadonlySet<string>>(new Set());
  const live = doses.filter((d) => !snoozed.has(d.id));
  if (live.length === 0) return null;
  const dose = live[cycle % live.length];
  const extra = live.length - 1;
  const state: MedBadgeState = dose.minutesUntil <= 0 ? 'due' : 'upcoming';
  return (
    <div
      dir="rtl"
      className={`flex h-[72px] w-full items-center gap-3 border-b border-[var(--dr-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-3 ${className}`.trim()}
    >
      <MedBadge name={dose.name} state={state} />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold">{dose.name}</span>
          {dose.fastingShifted && (
            <span className="shrink-0 rounded-full border border-[var(--dr-hairline)] px-2 text-[11px] text-[var(--text-primary)]">صيام</span>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <bdi className="tabular-nums">{dose.timeLabel}</bdi>
          <span>{countdown(dose.minutesUntil)}</span>
        </div>
      </div>
      {extra > 0 && (
        <button
          type="button"
          onClick={() => setCycle((c) => c + 1)}
          aria-label="الجرعة التالية في نفس الوقت"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--dr-hairline)] text-xs text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
        >
          <bdi dir="ltr" className="tabular-nums">+{extra}</bdi>
        </button>
      )}
      <GlassButton variant="primary" size="sm" onClick={() => onTake(dose.id)}>تم</GlassButton>
      <GlassButton
        variant="ghost" size="sm"
        onClick={() => { setSnoozed((s) => new Set(s).add(dose.id)); setCycle(0); }}
      >
        لاحقاً
      </GlassButton>
    </div>
  );
}
