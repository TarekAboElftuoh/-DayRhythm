import React, { useRef } from 'react';
import { haptic } from '../../../services/hapticBridge';

/** Sat -> Fri row matching Arabic week order; ids follow JS getDay() (0 = Sunday). */
const DAY_CHIPS: ReadonlyArray<{ id: number; label: string; full: string }> = [
  { id: 6, label: 'س', full: 'السبت' },
  { id: 0, label: 'ح', full: 'الأحد' },
  { id: 1, label: 'ن', full: 'الإثنين' },
  { id: 2, label: 'ث', full: 'الثلاثاء' },
  { id: 3, label: 'ر', full: 'الأربعاء' },
  { id: 4, label: 'خ', full: 'الخميس' },
  { id: 5, label: 'ج', full: 'الجمعة' },
];

export interface WeekdayPaintChipsProps {
  days: number[];
  onChange: (next: number[]) => void;
}

const dayIdAt = (x: number, y: number): number | null => {
  const el = document.elementFromPoint(x, y);
  const chip = el instanceof Element ? el.closest<HTMLElement>('[data-weekday]') : null;
  return chip ? Number(chip.dataset.weekday) : null;
};

/** Task-only swipe-paint weekday circles (keeps at least 1 selected day). */
export const WeekdayPaintChips: React.FC<WeekdayPaintChipsProps> = ({ days, onChange }) => {
  const paint = useRef<{ mode: boolean; lastId: number | null; current: number[] } | null>(null);

  const applyDay = (base: number[], id: number, on: boolean): number[] | null => {
    const has = base.includes(id);
    if (has === on) return null;
    const next = on ? [...base, id].sort((a, b) => a - b) : base.filter((d) => d !== id);
    return next.length > 0 ? next : null;
  };

  return (
    <div
      role="group"
      aria-label="أيام الأسبوع"
      className="flex items-center justify-between gap-1"
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        const id = dayIdAt(e.clientX, e.clientY);
        if (id === null) {
          paint.current = null;
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        const mode = !days.includes(id);
        const next = applyDay(days, id, mode);
        paint.current = { mode, lastId: id, current: next ?? days };
        if (next) {
          haptic('tick');
          onChange(next);
        }
      }}
      onPointerMove={(e) => {
        const state = paint.current;
        if (!state) return;
        const id = dayIdAt(e.clientX, e.clientY);
        if (id === null || id === state.lastId) return;
        state.lastId = id;
        const next = applyDay(state.current, id, state.mode);
        if (next) {
          state.current = next;
          haptic('tick');
          onChange(next);
        }
      }}
      onPointerUp={() => { paint.current = null; }}
      onPointerCancel={() => { paint.current = null; }}
    >
      {DAY_CHIPS.map((chip) => {
        const active = days.includes(chip.id);
        return (
          <div
            key={chip.id}
            role="button"
            tabIndex={0}
            data-weekday={chip.id}
            aria-label={chip.full}
            aria-pressed={active}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              const next = applyDay(days, chip.id, !active);
              if (next) {
                haptic('tick');
                onChange(next);
              }
            }}
            className={`flex h-11 w-11 shrink-0 cursor-pointer select-none items-center justify-center rounded-full border text-xs font-semibold transition-[background-color,border-color,color] duration-150 ${
              active
                ? 'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] text-[var(--text-muted)]'
            }`}
          >
            {chip.label}
          </div>
        );
      })}
    </div>
  );
};
