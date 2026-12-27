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
import { TimeText } from '../../ui/TimeText';

const DAY_MIN = 1440;
const STEP = 5;
const MAX_MIN = 1435;
const DEFAULT_WAKE_MIN = 390;
const DEFAULT_BEDTIME_MIN = 1380;

export interface DoseDayTrackProps {
  valueMin: number;
  onChangeMin: (min: number) => void;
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
  'dr-press dr-press--chip min-h-[44px] min-w-[44px] shrink-0 px-3 rounded-xl border border-hairline bg-[var(--bg-surface)] text-ink hover:border-[var(--dr-aqua)]/40 dr-phone-meta text-xs font-medium cursor-pointer';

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
    const wake = Math.round(wakeMin / STEP) * STEP;
    const bed = Math.round(bedtimeMin / STEP) * STEP;
    const span = (bed - wake) % DAY_MIN;
    return Number.isFinite(span) && span !== 0
      ? createAwakeTrackScale(wake, bed)
      : createAwakeTrackScale(DEFAULT_WAKE_MIN, DEFAULT_BEDTIME_MIN);
  }, [wakeMin, bedtimeMin]);

  const firstMin = scale.fromPos(0);
  const lastMin = (firstMin - STEP + DAY_MIN) % DAY_MIN;
  const minuteAt = (position: number) => {
    const next = scale.fromPos(position);
    return position > scale.sleepStartFrac && next === firstMin ? lastMin : next;
  };

  const lockedList = useMemo(() => [...locked], [locked]);
  const lockedHit = useMemo(() => findLockedAt(clampedMin, lockedList), [clampedMin, lockedList]);

  const existingTicks = useMemo(
    () =>
      existingTimes24
        .map((t24) => ({ t24, min: t24ToMin(t24) }))
        .filter((x): x is { t24: string; min: number } => x.min !== null && x.min >= 0 && x.min < DAY_MIN),
    [existingTimes24]
  );

  const stepMinute = (delta: number) => {
    for (let offset = STEP; offset < DAY_MIN; offset += STEP) {
      const candidate = (clampedMin + Math.sign(delta) * offset + DAY_MIN) % DAY_MIN;
      if (findLockedAt(candidate, lockedList)) continue;
      haptic('tick');
      onChangeMin(candidate);
      return;
    }
  };

  const alreadyAdded = existingTicks.some(({ min }) => min === clampedMin);
  const atLimit = existingTimes24.length >= maxDoses;
  const canAdd = !alreadyAdded && !atLimit && !lockedHit;

  return (
    <div dir="rtl" className={`space-y-3 [letter-spacing:0] ${className}`.trim()}>
      <div className="flex items-center justify-between gap-3">
        <span className="dr-phone-body text-sm text-[var(--text-muted)]">وقت الجرعة</span>
        <TimeText className="font-mono-tabular text-xl font-semibold text-ink" value={currentTime12} />
      </div>
      <ScrubTrack
        value={clampedMin}
        min={0}
        max={MAX_MIN}
        step={STEP}
        span={DAY_MIN}
        toValue={minuteAt}
        fromValue={scale.toPos}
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
        className="relative h-11 w-full cursor-pointer overflow-hidden rounded-full border border-hairline bg-[var(--bg-surface)]"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 flex items-center justify-center bg-track border-s border-hairline"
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
              className="pointer-events-none absolute inset-y-0 bg-[var(--dr-warning)]/20 border-x border-[var(--dr-warning)]/45"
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
            className="pointer-events-none absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--dr-aqua)]/75"
            style={{ left: `clamp(8px, ${scale.toPos(min) * 100}%, calc(100% - 8px))` }}
          />
        ))}

        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-6 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--dr-aqua)]"
          style={{ left: `clamp(8px, ${scale.toPos(clampedMin) * 100}%, calc(100% - 8px))` }}
        />
      </ScrubTrack>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 basis-full dr-phone-meta text-[13px] text-[var(--text-muted)] sm:flex-1">
          {lockedHit ? (
            <span className="text-[var(--status-warning)]">
              محجوز: {lockedHit.labelAr}
            </span>
          ) : atLimit ? (
            <span>بلغت الحد الأقصى للجرعات (<bdi dir="ltr">{maxDoses}</bdi>)</span>
          ) : alreadyAdded ? (
            <span>أُضيفت جرعة في هذا الوقت</span>
          ) : (
            <span>اسحب الشريط لضبط الوقت</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
          <button
            type="button"
            onClick={() => stepMinute(-STEP)}
            aria-label="تقديم 5 دقائق"
            className={NUDGE_BTN_CLS}
          >
            <bdi dir="ltr" className="font-mono-tabular">-5</bdi> د
          </button>
          <button
            type="button"
            onClick={() => stepMinute(STEP)}
            aria-label="تأخير 5 دقائق"
            className={NUDGE_BTN_CLS}
          >
            <bdi dir="ltr" className="font-mono-tabular">+5</bdi> د
          </button>
          <button
            type="button"
            disabled={!canAdd}
            onClick={() => {
              if (!canAdd) return;
              haptic('click');
              onAddDose(currentTime24);
            }}
            className="dr-press min-h-[44px] flex-1 sm:flex-initial shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)] dr-phone-meta text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus strokeWidth={2} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>أضف</span>
            <TimeText className="font-mono-tabular whitespace-nowrap" value={currentTime12} />
          </button>
        </div>
      </div>
    </div>
  );
};
