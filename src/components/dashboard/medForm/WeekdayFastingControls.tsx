import { canStartHorizontalGesture } from '../../../utils/edgeGuard';
import React, { useRef } from 'react';
import { haptic } from '../../../services/hapticBridge';
import { ARABIC_WEEKDAYS } from '../../../engines/lifeRhythmEngine';

export const DayPaintRow: React.FC<{
  days: number[];
  setDays: React.Dispatch<React.SetStateAction<number[]>>;
}> = ({ days, setDays }) => {
  const paintMode = useRef<boolean | null>(null);
  const cellAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y);
    const raw = el?.closest<HTMLElement>('[data-day]')?.dataset.day;
    return raw === undefined ? null : Number(raw);
  };
  const paint = (id: number, on: boolean) => {
    if (days.includes(id) === on) return;
    setDays((prev) => (on ? [...prev, id].sort((a, b) => a - b) : prev.filter((x) => x !== id)));
    haptic('tick');
  };

  return (
    <div
      role="group"
      aria-label="أيام الأسبوع"
      className="grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-1 touch-none select-none"
      onPointerDown={(e) => {
        if (!canStartHorizontalGesture(e)) return;
        const id = cellAt(e.clientX, e.clientY);
        if (id === null) return;
        const on = !days.includes(id);
        paintMode.current = on;
        paint(id, on);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (paintMode.current === null) return;
        const id = cellAt(e.clientX, e.clientY);
        if (id !== null) paint(id, paintMode.current);
      }}
      onPointerUp={() => { paintMode.current = null; }}
      onPointerCancel={() => { paintMode.current = null; }}
    >
      {ARABIC_WEEKDAYS.map((day) => {
        const on = days.includes(day.id);
        return (
          <button type="button"
            key={day.id}
            data-day={day.id}
            aria-pressed={on}
            onClick={event => { if (event.detail === 0) paint(day.id, !on); }}
            aria-label={day.fullAr}
            title={day.fullAr}
            className={`min-h-[44px] rounded-xl border dr-phone-meta text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer ${
              on
                ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
                : 'border-hairline bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-ink/20 sun:hover:border-[var(--dr-hairline-strong)]'
            }`}
          >
            {day.shortAr}
          </button>
        );
      })}
    </div>
  );
};
