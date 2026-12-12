import React, { useMemo, useRef, useState } from 'react';
import { Calendar, Clock, Flag, Plus, X } from 'lucide-react';
import type { DayTask } from '../../types/rhythm/dayTask';
import { MAX_QUICK_CAPTURE_CHARS } from '../../types/rhythm/waveTwo';
import {
  buildUnplacedCaptureTask,
  parseQuickCapture,
  removeCaptureChip,
  type QuickCaptureChip,
} from '../../engines/rhythm/quickCaptureParser';
import { haptic } from '../../services/hapticBridge';

interface UnplacedCaptureBarProps {
  /** Base "today" ISO used to resolve اليوم / بكرة. */
  baseTodayIso: string;
  /** Default date when no explicit date token is typed (today or tomorrow tab). */
  defaultDateIso: string;
  compact?: boolean;
  onCapture: (task: DayTask) => void;
}

function chipTone(chip: QuickCaptureChip): string {
  if (chip.kind === 'priority') {
    if (chip.value === 'high') {
      return 'border-rose-400/35 bg-rose-400/10 text-rose-200 [html.theme-sun_&]:text-rose-800';
    }
    if (chip.value === 'low') {
      return 'border-[var(--border-subtle)] bg-white/[0.04] text-[var(--text-muted)]';
    }
  }
  return 'border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] [html.theme-sun_&]:text-teal-900';
}

function ChipIcon({ kind }: { kind: QuickCaptureChip['kind'] }) {
  if (kind === 'duration') return <Clock strokeWidth={1.75} className="size-3.5 shrink-0" aria-hidden="true" />;
  if (kind === 'date') return <Calendar strokeWidth={1.75} className="size-3.5 shrink-0" aria-hidden="true" />;
  return <Flag strokeWidth={1.75} className="size-3.5 shrink-0" aria-hidden="true" />;
}

export const UnplacedCaptureBar: React.FC<UnplacedCaptureBarProps> = ({
  baseTodayIso,
  defaultDateIso,
  compact = false,
  onCapture,
}) => {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const parsed = useMemo(() => parseQuickCapture(draft, baseTodayIso), [draft, baseTodayIso]);
  const canSubmit = parsed.title.length > 0;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const task = buildUnplacedCaptureTask(parsed, { defaultDateIso, nowMs: Date.now() });
    if (!task) return;
    haptic('click');
    onCapture(task);
    setDraft('');
  };

  const handleRemoveChip = (chip: QuickCaptureChip) => {
    haptic('tick');
    setDraft((cur) => removeCaptureChip(cur, chip));
    inputRef.current?.focus();
  };

  return (
    <div dir="rtl" className={compact ? '' : 'mt-2.5 border-t border-[var(--border-subtle)] pt-2.5'}>
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          maxLength={MAX_QUICK_CAPTURE_CHARS}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="التقاط سريع للتوظيف (مثال: مراجعة 30 د بكرة !عاجل)"
          aria-label="التقاط سريع لمهمة جديدة في قائمة التوظيف"
          className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--dr-aqua)] focus:outline-none sm:text-sm"
        />
        <button
          type="submit"
          disabled={!canSubmit}
          aria-label="إضافة لقائمة التوظيف"
          className="flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 px-3 text-xs font-bold text-[var(--dr-aqua)] transition-colors duration-150 hover:bg-[var(--dr-aqua)]/25 disabled:cursor-not-allowed disabled:opacity-40 [html.theme-sun_&]:text-teal-900"
        >
          <Plus strokeWidth={2} className="size-4" aria-hidden="true" />
        </button>
      </form>

      {parsed.chips.length > 0 && (
        <div role="list" aria-label="قواعد الالتقاط المكتشفة" className="mt-2 flex flex-wrap items-center gap-1.5">
          {parsed.chips.map((chip) => (
            <button
              key={`${chip.kind}-${chip.start}`}
              type="button"
              role="listitem"
              onClick={() => handleRemoveChip(chip)}
              aria-label={`إزالة ${chip.labelAr}`}
              className={`inline-flex min-h-[44px] sm:min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors duration-150 hover:opacity-85 ${chipTone(chip)}`}
            >
              <ChipIcon kind={chip.kind} />
              <span>{chip.labelAr}</span>
              <X strokeWidth={2} className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
