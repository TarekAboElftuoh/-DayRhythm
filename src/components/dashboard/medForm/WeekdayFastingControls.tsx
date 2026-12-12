import React, { useRef } from 'react';
import { haptic } from '../../../services/hapticBridge';
import { ARABIC_WEEKDAYS } from '../../../engines/lifeRhythmEngine';

export const DayPaintRow: React.FC<{
  days: number[];
  setDays: React.Dispatch<React.SetStateAction<number[]>>;
}> = ({ days, setDays }) => {
  const paintMode = useRef<boolean | null>(null);
  const cellAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const raw = el?.closest<HTMLElement>('[data-day]')?.dataset.day;
    return raw === undefined ? null : Number(raw);
  };
  const paint = (id: number, on: boolean) => {
    if (days.includes(id) === on) return;
    setDays((prev) => (on ? [...prev, id].sort((a, b) => a - b) : prev.filter((x) => x !== id)));
    haptic('tick');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[13px] text-[var(--text-muted)]">
        <span>أيام التكرار</span>
        <span>
          {days.length === 0 ? 'يومياً' : <><bdi dir="ltr" className="font-mono-tabular">{days.length}</bdi> أيام</>}
        </span>
      </div>
      <div
        role="group"
        aria-label="أيام الأسبوع"
        className="grid grid-cols-7 gap-1 touch-none select-none"
        onPointerDown={(e) => {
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
            <span
              key={day.id}
              data-day={day.id}
              role="checkbox"
              aria-checked={on}
              aria-label={day.fullAr}
              title={day.fullAr}
              className={`min-h-[44px] rounded-xl border text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer ${
                on
                  ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] [html.theme-sun_&]:border-[#0a7a61] [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a6650]!'
                  : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-white/20 [html.theme-sun_&]:hover:border-[var(--sun-hairline-strong)]'
              }`}
            >
              {day.shortAr}
            </span>
          );
        })}
      </div>
    </div>
  );
};
