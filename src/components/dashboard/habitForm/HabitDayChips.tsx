import React, { useRef } from 'react';
import type { DashboardController } from '../useDashboardController';
import { litDays, toggleDay } from '../../../engines/rhythm/dayToggle';
import { haptic } from '../../../services/hapticBridge';
import { canStartHorizontalGesture } from '../../../utils/edgeGuard';

/** Sat → Fri, matching the requested row; ids follow JS getDay() (0 = Sunday). */
const DAY_CHIPS: Array<{ id: number; label: string }> = [
  { id: 6, label: 'س' }, { id: 0, label: 'ح' }, { id: 1, label: 'ن' }, { id: 2, label: 'ث' },
  { id: 3, label: 'ر' }, { id: 4, label: 'خ' }, { id: 5, label: 'ج' },
];

export const HabitDayChips: React.FC<Pick<DashboardController, 'habitCadence' | 'setHabitCadence' | 'habitDaysOfWeek' | 'setHabitDaysOfWeek'>> = ({
  habitCadence, setHabitCadence, habitDaysOfWeek, setHabitDaysOfWeek,
}) => {
  const dayPaint = useRef<{ mode: boolean; lastId: number | null } | null>(null);

  // ---- Swipe-to-paint days ---------------------------------------------------
  const dayIdAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const chip = el?.closest<HTMLElement>('[data-day]');
    return chip ? Number(chip.dataset.day) : null;
  };
  const biweekly = habitCadence === 'biweekly';
  const lit = litDays(habitCadence, habitDaysOfWeek);
  const paintDay = (id: number, mode: boolean) => {
    if (lit.includes(id) === mode) return;
    if (biweekly) {
      setHabitDaysOfWeek((prev) => (mode ? [...prev, id] : prev.filter((x) => x !== id)));
    } else {
      // All seven on = daily; the last lit day stays lit.
      const next = toggleDay(habitCadence, habitDaysOfWeek, id);
      if (next.cadence === habitCadence && next.daysOfWeek.length === habitDaysOfWeek.length) return;
      setHabitCadence(next.cadence);
      setHabitDaysOfWeek(next.daysOfWeek);
    }
    haptic('tick');
  };
  return (
        <div>
          <div
            className="grid grid-cols-7 gap-1"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => {
              if (!canStartHorizontalGesture(e)) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const id = dayIdAt(e.clientX, e.clientY);
              if (id === null) {
                dayPaint.current = null;
                return;
              }
              const mode = !lit.includes(id);
              dayPaint.current = { mode, lastId: id };
              paintDay(id, mode);
            }}
            onPointerMove={(e) => {
              const p = dayPaint.current;
              if (!p) return;
              const id = dayIdAt(e.clientX, e.clientY);
              if (id === null || id === p.lastId) return;
              p.lastId = id;
              paintDay(id, p.mode);
            }}
            onPointerUp={() => {
              dayPaint.current = null;
            }}
            onPointerCancel={() => {
              dayPaint.current = null;
            }}
          >
            {DAY_CHIPS.map((chip) => {
              const on = lit.includes(chip.id);
              return (
                <div
                  key={chip.id}
                  data-day={chip.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={on}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      paintDay(chip.id, !on);
                    }
                  }}
                  className={`h-11 w-full min-w-0 rounded-full border flex items-center justify-center dr-phone-meta text-xs font-semibold transition-colors cursor-pointer select-none ${
                    on
                      ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
                      : 'border-[var(--dr-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                >
                  {chip.label}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-center dr-phone-meta text-xs text-[var(--text-muted)]">
            {biweekly
              ? <>دون تحديد تتكرر كل <bdi dir="ltr" className="tabular-nums">14</bdi> يوماً</>
              : 'اختر أيام الأسبوع · اختيار الكل يعني يومياً'}
          </p>
        </div>
  );
};
