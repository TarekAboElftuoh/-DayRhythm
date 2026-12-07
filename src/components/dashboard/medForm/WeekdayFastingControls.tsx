import React, { useRef } from 'react';
import { PillSegment } from '../../ui/scrub/PillSegment';
import { haptic } from '../../../services/hapticBridge';
import { ARABIC_WEEKDAYS } from '../../../engines/lifeRhythmEngine';
import type { MedicationFastingPolicy } from '../../../types/dayrhythm';

const SHORT_DAY_CHAR: Record<number, string> = { 6: 'س', 0: 'ح', 1: 'ن', 2: 'ث', 3: 'ر', 4: 'خ', 5: 'ج' };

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
      <div className="flex items-center justify-between text-[11px] text-zinc-400 [html.theme-sun_&]:text-zinc-600">
        <span>أيام التكرار</span>
        <span className="font-mono-tabular text-zinc-500">
          {days.length === 0 ? 'يومياً' : `${days.length} أيام`}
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
                  ? 'border-[#7FFFD4] bg-[#7FFFD4]/15 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61] [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a7a61]'
                  : 'border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.03] text-zinc-400 [html.theme-sun_&]:text-zinc-600 hover:border-white/20 [html.theme-sun_&]:hover:border-black/20'
              }`}
            >
              {SHORT_DAY_CHAR[day.id] ?? day.shortAr}
            </span>
          );
        })}
      </div>
    </div>
  );
};

const FASTING_SEGMENTS: ReadonlyArray<{ value: MedicationFastingPolicy; labelAr: string }> = [
  { value: 'auto-nearest', labelAr: 'تلقائي' },
  { value: 'before-fajr', labelAr: 'سحور' },
  { value: 'after-maghrib', labelAr: 'إفطار' },
  { value: 'skip', labelAr: 'تخطي' },
  { value: 'unchanged', labelAr: 'ثابت' },
];

export const FastingPolicyBar: React.FC<{
  value: MedicationFastingPolicy;
  onChange: (v: MedicationFastingPolicy) => void;
}> = ({ value, onChange }) => (
  <div className="relative flex h-11 overflow-hidden rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#000000] [html.theme-sun_&]:bg-black/[0.04]" role="radiogroup" aria-label="سياسة الصيام">
    <PillSegment
      labels={FASTING_SEGMENTS.map((s) => s.labelAr)}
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
