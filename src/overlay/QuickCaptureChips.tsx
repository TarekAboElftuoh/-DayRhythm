import React from 'react';
import type { QuickOverlayPayload } from '../types/rhythm/waveTwo';
import { chipChoices, type QuickCaptureOptions } from './quickPayload';

const chipClass = (active: boolean) =>
  `dr-press dr-press--chip min-h-[44px] min-w-[44px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
    active
      ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
      : 'border-[var(--border-subtle)] bg-[var(--bg-locked)] text-[var(--text-muted)]'
  }`;

/** Optional priority and duration for the next captured task. Tapping the active chip clears it. */
export const QuickCaptureChips: React.FC<{
  payload: QuickOverlayPayload | null;
  value: QuickCaptureOptions;
  onChange: (next: QuickCaptureOptions) => void;
}> = ({ payload, value, onChange }) => {
  const { priorities, durations } = chipChoices(payload);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="أولوية المهمة" className="flex flex-wrap gap-1">
        {priorities.map((c) => (
          <button
            key={c.value}
            type="button"
            aria-pressed={value.priority === c.value}
            onClick={() => onChange({ ...value, priority: value.priority === c.value ? null : c.value })}
            className={chipClass(value.priority === c.value)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div role="group" aria-label="مدة المهمة" className="flex flex-wrap gap-1">
        {durations.map((c) => (
          <button
            key={c.value}
            type="button"
            aria-pressed={value.durationMin === c.value}
            onClick={() => onChange({ ...value, durationMin: value.durationMin === c.value ? null : c.value })}
            className={chipClass(value.durationMin === c.value)}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
};
