import React, { useRef } from 'react';
import { PillSegment } from '../../ui/scrub/PillSegment';
import { SCRUB_BORDER } from '../../ui/scrub/tokens';
import { haptic } from '../../../services/hapticBridge';
import { ARABIC_WEEKDAYS } from '../../../engines/lifeRhythmEngine';
import type { MedicationFastingPolicy } from '../../../types/dayrhythm';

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
    <div className="flex items-center justify-between gap-2">
      <div
        role="group"
        aria-label="أيام الأسبوع"
        className="flex items-center gap-1 touch-none select-none"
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
        onPointerUp={() => {
          paintMode.current = null;
        }}
        onPointerCancel={() => {
          paintMode.current = null;
        }}
      >
        {ARABIC_WEEKDAYS.map((day) => {
          const on = days.includes(day.id);
          return (
            <span
              key={day.id}
              data-day={day.id}
              role="checkbox"
              aria-checked={on}
              className={`w-8 h-8 rounded-full border text-xs font-bold flex items-center justify-center ${
                on ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)] text-black' : 'border-white/12 text-zinc-400'
              }`}
            >
              {day.shortAr}
            </span>
          );
        })}
      </div>
      <span className="text-xs text-zinc-500 shrink-0">{days.length === 0 ? 'كل يوم' : ''}</span>
    </div>
  );
};

const FASTING_SEGMENTS: ReadonlyArray<{ value: MedicationFastingPolicy; icon: string; labelAr: string }> = [
  { value: 'auto-nearest', icon: '✨', labelAr: 'تلقائي' },
  { value: 'before-fajr', icon: '🌌', labelAr: 'سحور' },
  { value: 'after-maghrib', icon: '🌇', labelAr: 'إفطار' },
  { value: 'skip', icon: '⏭️', labelAr: 'تخطي' },
  { value: 'unchanged', icon: '📌', labelAr: 'ثابت' },
];

export const FastingPolicyBar: React.FC<{
  value: MedicationFastingPolicy;
  onChange: (v: MedicationFastingPolicy) => void;
}> = ({ value, onChange }) => (
  <div className={`relative flex h-9 overflow-hidden rounded-full ${SCRUB_BORDER} bg-black`} role="radiogroup" aria-label="سياسة الصيام">
    <PillSegment
      labels={FASTING_SEGMENTS.map((s) => `${s.icon} ${s.labelAr}`)}
      index={FASTING_SEGMENTS.findIndex((s) => s.value === value)}
      layoutId="med-fasting-pill"
    />
    <div className="absolute inset-0 flex">
      {FASTING_SEGMENTS.map((s) => (
        <button
          key={s.value}
          type="button"
          role="radio"
          aria-checked={value === s.value}
          aria-label={`سياسة الصيام: ${s.labelAr}`}
          title={`سياسة الصيام: ${s.labelAr}`}
          onClick={() => {
            if (value === s.value) return;
            haptic('tick');
            onChange(s.value);
          }}
          className="flex-1 cursor-pointer opacity-0"
        />
      ))}
    </div>
  </div>
);
