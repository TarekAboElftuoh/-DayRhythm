import React, { useMemo } from 'react';
import { Moon, Plus } from 'lucide-react';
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
import { createAwakeTrackScale } from './awakeTrackScale';

const DAY_MIN = 1440;
const STEP = 5;
const MAX_MIN = 1435;
const DEFAULT_WAKE_MIN = 390;
const DEFAULT_BEDTIME_MIN = 1380;

export interface DoseDayTrackProps {
  valueMin: number;
  onChangeMin: (min: number, immediate?: boolean) => void;
  existingTimes24: readonly string[];
  locked?: readonly MedLockedInterval[];
  onAddDose: (time24: string) => void;
  wakeMin?: number;
  bedtimeMin?: number;
  maxDoses?: number;
  language?: AppLanguage;
  className?: string;
}

const NUDGE_BTN_CLS =
  'min-h-[44px] min-w-[44px] shrink-0 px-2.5 rounded-xl border border-white/15 bg-zinc-900/80 text-[var(--text-primary)] hover:border-[var(--dr-aqua)]/40 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-white [html.theme-sun_&]:hover:border-[#0a7a61]/40 text-xs font-medium cursor-pointer transition-colors';

/**
 * Awake-focused 5-minute-grid scrub track (84% awake / 16% sleep cap) with locked bands,
 * existing dose ticks, +/-5m precision nudges, and explicit "+ أضف {time}" confirmation.
 */
export const DoseDayTrack: React.FC<DoseDayTrackProps> = ({
  valueMin,
  onChangeMin,
  existingTimes24,
  locked = [],
  onAddDose,
  wakeMin = DEFAULT_WAKE_MIN,
  bedtimeMin = DEFAULT_BEDTIME_MIN,
  maxDoses = 6,
  language = 'ar',
  className = '',
}) => {
  const clampedMin = Math.max(0, Math.min(MAX_MIN, Math.round(valueMin / STEP) * STEP));
  const currentTime24 = minToT24(clampedMin);
  const currentTime12 = formatTime24To12h(currentTime24, language);

  const scale = useMemo(() => {
    const span = ((bedtimeMin - wakeMin) % DAY_MIN + DAY_MIN) % DAY_MIN;
    return Number.isFinite(span) && span > 0
      ? createAwakeTrackScale(wakeMin, bedtimeMin)
      : createAwakeTrackScale(DEFAULT_WAKE_MIN, DEFAULT_BEDTIME_MIN);
  }, [wakeMin, bedtimeMin]);

  const lockedList = useMemo(() => [...locked], [locked]);
  const lockedHit = useMemo(() => findLockedAt(clampedMin, lockedList), [clampedMin, lockedList]);

  const existingTicks = useMemo(
    () =>
      existingTimes24
        .map((t24) => ({ t24, min: t24ToMin(t24) }))
        .filter((x): x is { t24: string; min: number } => x.min !== null),
    [existingTimes24]
  );

  const stepMinute = (delta: number) => {
    const rawNext = ((clampedMin + delta) % DAY_MIN + DAY_MIN) % DAY_MIN;
    let candidate = rawNext;
    if (lockedList.length > 0) {
      const hit = findLockedAt(rawNext, lockedList);
      if (hit) {
        candidate =
          delta > 0
            ? ((Math.ceil(hit.endMin / STEP) * STEP) % DAY_MIN + DAY_MIN) % DAY_MIN
            : ((Math.floor((hit.startMin - 1) / STEP) * STEP) % DAY_MIN + DAY_MIN) % DAY_MIN;
      }
      candidate = resolveRelease(candidate, lockedList);
    }
    haptic('tick');
    onChangeMin(candidate, true);
  };

  const alreadyAdded = existingTimes24.includes(currentTime24);
  const atLimit = existingTimes24.length >= maxDoses;
  const canAdd = !alreadyAdded && !atLimit && !lockedHit;

  return (
    <div dir="rtl" className={`space-y-2.5 [letter-spacing:0] ${className}`.trim()}>
      <ScrubTrack
        value={clampedMin}
        min={0}
        max={MAX_MIN}
        step={STEP}
        span={DAY_MIN}
        toValue={scale.fromPos}
        resolve={lockedList.length > 0 ? (prev, next) => resolveDragTarget(prev, next, lockedList) : undefined}
        onChange={(v) => {
          haptic('tick');
          onChangeMin(v, false);
        }}
        onRelease={(v) => {
          const snapped = lockedList.length > 0 ? resolveRelease(v, lockedList) : v;
          haptic('click');
          onChangeMin(snapped, true);
        }}
        aria-label="اختيار وقت الجرعة على مدار اليوم"
        aria-valuetext={currentTime12}
        className="relative h-11 w-full cursor-pointer overflow-hidden rounded-full border border-white/10 bg-black [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-white"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 flex items-center justify-center bg-zinc-900/90 border-s border-white/10 [html.theme-sun_&]:bg-zinc-200/80 [html.theme-sun_&]:border-black/10"
          style={{
            left: `${scale.sleepStartFrac * 100}%`,
            width: `${(1 - scale.sleepStartFrac) * 100}%`,
          }}
        >
          <Moon strokeWidth={1.75} className="w-3.5 h-3.5 text-[var(--text-muted)]" />
        </span>

        {lockedList.flatMap((band, idx) =>
          scale.mapInterval(band.startMin, band.endMin).map((seg, segIdx) => (
            <span
              key={`${band.startMin}-${band.endMin}-${idx}-${segIdx}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 bg-rose-500/15 border-x border-rose-400/20"
              style={{
                left: `${seg.startFrac * 100}%`,
                width: `${Math.max(0.5, (seg.endFrac - seg.startFrac) * 100)}%`,
              }}
            />
          ))
        )}

        {existingTicks.map(({ t24, min }) => (
          <span
            key={t24}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--dr-aqua)]/75 [html.theme-sun_&]:bg-[#0a7a61]/75"
            style={{ left: `${scale.toPos(min) * 100}%` }}
          />
        ))}

        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-6 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--dr-aqua)] [html.theme-sun_&]:bg-[#0a7a61]"
          style={{ left: `${scale.toPos(clampedMin) * 100}%` }}
        />
      </ScrubTrack>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 text-xs text-[var(--text-primary)] opacity-75 truncate">
          {lockedHit ? (
            <span className="text-rose-400 [html.theme-sun_&]:text-rose-800">
              محجوز: {lockedHit.labelAr}
            </span>
          ) : atLimit ? (
            <span>الحد الأقصى <bdi dir="ltr">{maxDoses}</bdi> جرعات</span>
          ) : (
            <span>اسحب الشريط لضبط الميعاد</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => stepMinute(-STEP)}
            aria-label="تقديم 5 دقائق"
            className={NUDGE_BTN_CLS}
          >
            <bdi dir="ltr" className="font-mono-tabular">-5 د</bdi>
          </button>
          <button
            type="button"
            onClick={() => stepMinute(STEP)}
            aria-label="تأخير 5 دقائق"
            className={NUDGE_BTN_CLS}
          >
            <bdi dir="ltr" className="font-mono-tabular">+5 د</bdi>
          </button>
          <button
            type="button"
            disabled={!canAdd}
            onClick={() => {
              if (!canAdd) return;
              haptic('click');
              onAddDose(currentTime24);
            }}
            className="min-h-[44px] shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] [html.theme-sun_&]:border-[#0a7a61]/50 [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a6650]! text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Plus strokeWidth={2} className="w-4 h-4 shrink-0" />
            <span>أضف</span>
            <bdi dir="ltr" className="font-mono-tabular">
              {currentTime12}
            </bdi>
          </button>
        </div>
      </div>
    </div>
  );
};
