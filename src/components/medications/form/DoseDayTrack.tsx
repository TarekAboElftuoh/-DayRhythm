import React, { useMemo } from 'react';
import { Plus } from 'lucide-react';
import type { AppLanguage } from '../../../types/dayrhythm';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { haptic } from '../../../services/hapticBridge';
import { ScrubTrack } from '../../ui/scrub/ScrubTrack';
import {
  findLockedAt,
  minToT24,
  resolveDragTarget,
  resolveRelease,
  t24ToMin,
  type MedLockedInterval,
} from '../../dashboard/medLockedAnchors';

const DAY_MIN = 1440;
const STEP = 5;
const MAX_MIN = 1435;

export interface DoseDayTrackProps {
  valueMin: number;
  onChangeMin: (min: number) => void;
  existingTimes24: readonly string[];
  locked?: readonly MedLockedInterval[];
  onAddDose: (time24: string) => void;
  maxDoses?: number;
  language?: AppLanguage;
  className?: string;
}

/**
 * 24-hour 5-minute-grid scrub track showing locked intervals and existing dose ticks.
 * Requires explicit "+ أضف {time}" tap to add a dose (never auto-adds on drag release).
 */
export const DoseDayTrack: React.FC<DoseDayTrackProps> = ({
  valueMin,
  onChangeMin,
  existingTimes24,
  locked = [],
  onAddDose,
  maxDoses = 6,
  language = 'ar',
  className = '',
}) => {
  const clampedMin = Math.max(0, Math.min(MAX_MIN, Math.round(valueMin / STEP) * STEP));
  const currentTime24 = minToT24(clampedMin);
  const currentTime12 = formatTime24To12h(currentTime24, language);

  const lockedList = useMemo(() => [...locked], [locked]);
  const lockedHit = useMemo(() => findLockedAt(clampedMin, lockedList), [clampedMin, lockedList]);

  const existingTicks = useMemo(
    () =>
      existingTimes24
        .map((t24) => ({ t24, min: t24ToMin(t24) }))
        .filter((x): x is { t24: string; min: number } => x.min !== null),
    [existingTimes24]
  );

  const alreadyAdded = existingTimes24.includes(currentTime24);
  const atLimit = existingTimes24.length >= maxDoses;
  const canAdd = !alreadyAdded && !atLimit && !lockedHit;

  return (
    <div dir="rtl" className={`space-y-2.5 ${className}`.trim()}>
      <ScrubTrack
        value={clampedMin}
        min={0}
        max={MAX_MIN}
        step={STEP}
        span={DAY_MIN}
        resolve={lockedList.length > 0 ? (prev, next) => resolveDragTarget(prev, next, lockedList) : undefined}
        onChange={(v) => {
          haptic('tick');
          onChangeMin(v);
        }}
        onRelease={(v) => {
          const snapped = lockedList.length > 0 ? resolveRelease(v, lockedList) : v;
          haptic('click');
          onChangeMin(snapped);
        }}
        aria-label="اختيار وقت الجرعة على مدار اليوم"
        aria-valuetext={currentTime12}
        className="relative h-11 w-full cursor-pointer overflow-hidden rounded-full border border-white/10 bg-black [html.theme-sun_&]:border-black/15 [html.theme-sun_&]:bg-white"
      >
        {lockedList.map((band, idx) => {
          const leftPct = (band.startMin / DAY_MIN) * 100;
          const widthPct = Math.max(0.5, ((band.endMin - band.startMin) / DAY_MIN) * 100);
          return (
            <span
              key={`${band.startMin}-${band.endMin}-${idx}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 bg-rose-500/15 border-x border-rose-400/20"
              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
            />
          );
        })}

        {existingTicks.map(({ t24, min }) => (
          <span
            key={t24}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#7FFFD4]/75 [html.theme-sun_&]:bg-[#0a7a61]/75"
            style={{ left: `${(min / DAY_MIN) * 100}%` }}
          />
        ))}

        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-6 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#7FFFD4] [html.theme-sun_&]:bg-[#0a7a61]"
          style={{ left: `${(clampedMin / DAY_MIN) * 100}%` }}
        />
      </ScrubTrack>

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 text-xs text-zinc-400 [html.theme-sun_&]:text-zinc-600 truncate">
          {lockedHit ? (
            <span className="text-rose-400 [html.theme-sun_&]:text-rose-600">
              محجوز: {lockedHit.labelAr}
            </span>
          ) : atLimit ? (
            <span>الحد الأقصى {maxDoses} جرعات</span>
          ) : (
            <span>اسحب الشريط لضبط الميعاد</span>
          )}
        </div>

        <button
          type="button"
          disabled={!canAdd}
          onClick={() => {
            if (!canAdd) return;
            haptic('click');
            onAddDose(currentTime24);
          }}
          className="min-h-[44px] shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#7FFFD4]/50 bg-[#7FFFD4]/15 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/50 [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a7a61] text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Plus strokeWidth={2} className="w-4 h-4 shrink-0" />
          <span>أضف</span>
          <bdi dir="ltr" className="font-mono-tabular">
            {currentTime12}
          </bdi>
        </button>
      </div>
    </div>
  );
};
