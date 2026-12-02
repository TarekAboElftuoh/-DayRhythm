import React, { useEffect, useRef } from 'react';
import { AlertCircle } from 'lucide-react';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { PillSegment } from '../ui/scrub/PillSegment';
import { haptic, type HapticKind } from '../../services/hapticBridge';
import { ARABIC_WEEKDAYS, computeMedicationDaysLeft } from '../../engines/lifeRhythmEngine';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { SCRUB_BORDER } from '../ui/scrub/tokens';
import type { MedicationFastingPolicy } from '../../types/dayrhythm';
import type { DashboardController } from './useDashboardController';
import {
  findLockedAt,
  minToT24,
  resolveDragTarget,
  resolveRelease,
  t24ToMin,
  type MedLockedInterval,
} from './medLockedAnchors';

type AnySetter = (v: any) => void;

const tick = (kind: HapticKind = 'tick') => haptic(kind);
const pad = (n: number) => String(n).padStart(2, '0');

export const MEAL_ANCHORS = [
  { id: 'breakfast', icon: '🌅', labelAr: 'فطار', time24: '08:00' },
  { id: 'lunch', icon: '🍽️', labelAr: 'غداء', time24: '14:00' },
  { id: 'dinner', icon: '🌙', labelAr: 'عشاء', time24: '20:00' },
  { id: 'sleep', icon: '🛏️', labelAr: 'نوم', time24: '22:30' },
];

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

export const DoseTimeControls: React.FC<{
  language: DashboardController['language'];
  times24: string[];
  setTimes24: AnySetter;
  hour12: number;
  minute: string | number;
  period: string;
  setHour12: AnySetter;
  setMinute: AnySetter;
  setPeriod: AnySetter;
  applyTime: (t24: string, a: AnySetter, b: AnySetter, c: AnySetter) => void;
  locked: MedLockedInterval[];
}> = (p) => {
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
                tick();
                if (on) {
                  p.setTimes24((prev: string[]) => prev.filter((x) => x !== t));
                } else {
                  setTime(t);
                  p.setTimes24((prev: string[]) =>
                    prev.includes(t) ? prev : [...prev, t].slice(0, 6)
                  );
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
          pxPerStep={6}
          resolve={(prev, next) => resolveDragTarget(prev, next, p.locked)}
          onChange={(v) => {
            tick();
            setTime(minToT24(v));
          }}
          onRelease={(v) => {
            const t = minToT24(resolveRelease(v, p.locked));
            haptic('click');
            setTime(t);
            p.setTimes24((prev: string[]) => (prev.includes(t) ? prev : [...prev, t].slice(0, 6)));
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
                  tick();
                  p.setTimes24((prev: string[]) => prev.filter((x) => x !== t24));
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
            tick('tick');
          }
        }}
        onPointerUp={() => {
          const s = drag.current;
          drag.current = null;
          if (s && !s.moved && num === null) {
            onChange('30');
            tick('click');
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
          tick('click');
          onChange(String(Math.min(500, (num ?? 0) + 30)));
        }}
        className="min-h-[34px] px-2.5 rounded-full border border-white/15 text-xs font-bold text-zinc-200 hover:text-[var(--dr-aqua)] cursor-pointer"
      >
        +30
      </button>
    </div>
  );
};

export const DayPaintRow: React.FC<{ days: number[]; setDays: AnySetter }> = ({ days, setDays }) => {
  const paintMode = useRef<boolean | null>(null);
  const cellAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const raw = el?.closest<HTMLElement>('[data-day]')?.dataset.day;
    return raw === undefined ? null : Number(raw);
  };
  const paint = (id: number, on: boolean) => {
    if (days.includes(id) === on) return;
    setDays((prev: number[]) =>
      on ? [...prev, id].sort((a, b) => a - b) : prev.filter((x) => x !== id)
    );
    tick();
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
            tick();
            onChange(s.value);
          }}
          className="flex-1 cursor-pointer opacity-0"
        />
      ))}
    </div>
  </div>
);
