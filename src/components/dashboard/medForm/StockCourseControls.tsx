import React, { useRef } from 'react';
import { AlertCircle } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { computeMedicationDaysLeft } from '../../../engines/lifeRhythmEngine';

export function estimateCourseEnd(
  remaining: string,
  plannedDoses: number,
  days: number[],
  todayIso: string
): string {
  const n = Math.round(Number(remaining));
  if (!remaining.trim() || !Number.isFinite(n) || n <= 0 || !todayIso) return '';
  const left = Math.max(
    1,
    Math.ceil(computeMedicationDaysLeft(n, Math.max(1, plannedDoses), days.length > 0 ? days : undefined))
  );
  const end = new Date(`${todayIso}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + left - 1);
  return end.toISOString().slice(0, 10);
}

export const NoteToggle: React.FC<{ open: boolean; onToggle: () => void }> = ({ open, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-expanded={open}
    aria-label="ملاحظة"
    title="ملاحظة"
    className={`shrink-0 w-8 h-8 rounded-xl border text-sm flex items-center justify-center cursor-pointer transition-colors ${
      open ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15' : 'border-white/12 text-zinc-400 hover:text-[var(--dr-aqua)]'
    }`}
  >
    📝
  </button>
);

/** Replaces the save button while a dose sits in a locked anchor: same row, same height, no layout shift. */
export const LockedConflictNotice: React.FC<{ conflict: { time24: string; anchorLabel: string } | null }> = ({ conflict }) => {
  if (!conflict) return null;
  return (
    <span
      role="alert"
      title={`يتعارض مع ${conflict.anchorLabel}`}
      className="inline-flex min-h-[34px] max-w-[12rem] items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs font-semibold text-zinc-300"
    >
      <AlertCircle strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
      <span className="truncate">تعارض: {conflict.anchorLabel.replace(/\s*\(.*\)\s*$/, '')}</span>
    </span>
  );
};

export const StockPill: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => {
  const drag = useRef<{ x: number; base: number; moved: boolean } | null>(null);
  const trimmed = value.trim();
  const num = trimmed === '' ? null : Math.max(0, Math.min(500, Math.round(Number(trimmed) || 0)));
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, base: num ?? 0, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const s = drag.current;
          if (!s) return;
          const steps = Math.round((e.clientX - s.x) / 12);
          if (steps !== 0) s.moved = true;
          const next = String(Math.max(0, Math.min(500, s.base + steps)));
          if (s.moved && next !== trimmed) {
            onChange(next);
            haptic('tick');
          }
        }}
        onPointerUp={() => {
          const s = drag.current;
          drag.current = null;
          if (s && !s.moved && num === null) {
            onChange('30');
            haptic('click');
          }
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        style={{ touchAction: 'none' }}
        aria-label="المخزون: اسحب يمين أو يسار للتعديل"
        className="flex-1 min-h-[34px] rounded-full border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 px-3 py-1 text-xs font-bold text-[var(--dr-aqua)] font-mono-tabular select-none cursor-ew-resize"
      >
        💊 {num === null ? 'مخزون' : `${num} جرعات`}
      </button>
      <button
        type="button"
        onClick={() => {
          haptic('click');
          onChange(String(Math.min(500, (num ?? 0) + 30)));
        }}
        className="min-h-[34px] px-2.5 rounded-full border border-white/15 text-xs font-bold text-zinc-200 hover:text-[var(--dr-aqua)] cursor-pointer"
      >
        +30
      </button>
    </div>
  );
};
