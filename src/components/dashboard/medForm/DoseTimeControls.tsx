import React, { useEffect } from 'react';
import { ScrubTrack } from '../../ui/scrub/ScrubTrack';
import { haptic } from '../../../services/hapticBridge';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import type { DashboardController } from '../useDashboardController';
import {
  findLockedAt,
  minToT24,
  resolveDragTarget,
  resolveRelease,
  t24ToMin,
  type MedLockedInterval,
} from '../medLockedAnchors';

const pad = (n: number) => String(n).padStart(2, '0');

export const MEAL_ANCHORS = [
  { id: 'breakfast', icon: '🌅', labelAr: 'فطار', time24: '08:00' },
  { id: 'lunch', icon: '🍽️', labelAr: 'غداء', time24: '14:00' },
  { id: 'dinner', icon: '🌙', labelAr: 'عشاء', time24: '20:00' },
  { id: 'sleep', icon: '🛏️', labelAr: 'نوم', time24: '22:30' },
];

export interface DoseTimeControlsProps {
  language: DashboardController['language'];
  times24: string[];
  setTimes24: React.Dispatch<React.SetStateAction<string[]>>;
  hour12: number;
  minute: string | number;
  period: 'AM' | 'PM';
  setHour12: React.Dispatch<React.SetStateAction<number>>;
  setMinute: React.Dispatch<React.SetStateAction<string>>;
  setPeriod: React.Dispatch<React.SetStateAction<'AM' | 'PM'>>;
  applyTime: (
    t24: string,
    a: React.Dispatch<React.SetStateAction<number>>,
    b: React.Dispatch<React.SetStateAction<string>>,
    c: React.Dispatch<React.SetStateAction<'AM' | 'PM'>>
  ) => void;
  locked: MedLockedInterval[];
}

export const DoseTimeControls: React.FC<DoseTimeControlsProps> = (p) => {
  const h24 = (p.hour12 % 12) + (p.period === 'PM' ? 12 : 0);
  const mm = Math.max(0, Math.min(59, Math.round(Number(p.minute) || 0)));
  const curMin = h24 * 60 + mm;
  const current = `${pad(h24)}:${pad(mm)}`;
  const sliderVal = Math.min(1435, Math.round(curMin / 5) * 5);
  const setTime = (t24: string) => p.applyTime(t24, p.setHour12, p.setMinute, p.setPeriod);

  // Release guard: if the selected time ever sits inside a locked anchor, snap it out.
  useEffect(() => {
    if (findLockedAt(curMin, p.locked)) setTime(minToT24(resolveRelease(curMin, p.locked)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curMin, p.locked]);

  // Meal pills are validated against locked anchors before they are applied.
  const pillTime = (t24: string): string => {
    const min = t24ToMin(t24);
    return min === null ? t24 : minToT24(resolveRelease(min, p.locked));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {MEAL_ANCHORS.map((m) => {
          const t = pillTime(m.time24);
          const on = p.times24.includes(t);
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                haptic('tick');
                if (on) {
                  p.setTimes24((prev) => prev.filter((x) => x !== t));
                } else {
                  setTime(t);
                  p.setTimes24((prev) => (prev.includes(t) ? prev : [...prev, t].slice(0, 6)));
                }
              }}
              className={`px-2.5 py-1 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
                on
                  ? 'border-[var(--dr-success)] bg-[var(--dr-success)]/15 text-[var(--dr-success)]'
                  : 'border-white/12 text-zinc-300 hover:border-[var(--dr-aqua)]/45'
              }`}
            >
              {m.icon} {m.labelAr}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <ScrubTrack
          value={sliderVal}
          min={0}
          max={1435}
          step={5}
          span={1440}
          resolve={(prev, next) => resolveDragTarget(prev, next, p.locked)}
          onChange={(v) => {
            haptic('tick');
            setTime(minToT24(v));
          }}
          onRelease={(v) => {
            const t = minToT24(resolveRelease(v, p.locked));
            haptic('click');
            setTime(t);
            p.setTimes24((prev) => (prev.includes(t) ? prev : [...prev, t].slice(0, 6)));
          }}
          className="relative h-9 flex-1 cursor-pointer overflow-hidden rounded-full"
          aria-label="اختيار الميعاد"
          aria-valuetext={formatTime24To12h(current, p.language)}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--dr-aqua)]/15"
            style={{ width: `${(sliderVal / 1440) * 100}%` }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 h-5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--dr-aqua)]"
            style={{ left: `${(sliderVal / 1440) * 100}%` }}
          />
        </ScrubTrack>
        <span className="font-mono-tabular text-xs text-[var(--dr-aqua)] shrink-0 w-[4.5rem] text-start">
          {formatTime24To12h(current, p.language)}
        </span>
      </div>

      {p.times24.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {p.times24.map((t24) => (
            <span
              key={t24}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 px-2 py-0.5 text-xs font-mono-tabular text-[var(--dr-aqua)]"
            >
              {formatTime24To12h(t24, p.language)}
              <button
                type="button"
                onClick={() => {
                  haptic('tick');
                  p.setTimes24((prev) => prev.filter((x) => x !== t24));
                }}
                className="text-zinc-400 hover:text-white cursor-pointer"
                aria-label="إزالة الجرعة"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
