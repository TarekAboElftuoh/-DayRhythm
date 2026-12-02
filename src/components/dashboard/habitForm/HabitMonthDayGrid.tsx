import React from 'react';
import { haptic } from '../../../services/hapticBridge';

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const QUICK: Array<{ label: string; day: number }> = [
  { label: 'أول الشهر 1', day: 1 },
  { label: 'نص الشهر 15', day: 15 },
  { label: 'آخر الشهر 30', day: 30 },
];

/** Pure-GUI day-of-month picker: quick chips + 7-column 1–31 grid. */
export const HabitMonthDayGrid: React.FC<{ value: number; onChange: (v: number) => void }> = ({ value, onChange }) => {
  const pick = (d: number) => {
    if (d !== value) haptic('tick');
    onChange(d);
  };
  return (
    <div className="space-y-2 rounded-2xl border border-white/10 bg-black p-3">
      <div className="flex gap-1.5" role="group" aria-label="أيام سريعة">
        {QUICK.map((q) => (
          <button
            key={q.day}
            type="button"
            aria-pressed={value === q.day}
            onClick={() => pick(q.day)}
            className={`flex-1 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
              value === q.day ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400 hover:text-white'
            }`}
          >
            {q.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label="يوم الشهر">
        {DAYS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={value === d}
            onClick={() => pick(d)}
            className={`aspect-square rounded-lg text-xs font-mono-tabular font-bold cursor-pointer transition-colors ${
              value === d ? 'bg-[var(--dr-aqua)] text-black' : 'bg-white/[0.03] text-zinc-300 hover:bg-white/10'
            }`}
          >
            {d}
          </button>
        ))}
      </div>
    </div>
  );
};
