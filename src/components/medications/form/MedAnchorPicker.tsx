import { FormSection } from './FormSection';
import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { AppLanguage, MedAnchorRef, MedDoseAnchor } from '../../../types/dayrhythm';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import {
  medPrayerEdgeAnchor,
  resolveMedAnchorMinutes,
  resolveMedPrayerCollision,
  type MedAnchorContext,
} from '../../../engines/rhythm/medAnchorEdge';
import { haptic } from '../../../services/hapticBridge';
import { minToT24, t24ToMin } from '../../dashboard/medLockedAnchors';
import { PrayerEdgeChoices, prayerSideLabel, type PrayerRef, type PrayerSide } from './ConflictPill';
import {
  AnchorModeTabs,
  MedAnchorChipControls,
  OFFSETS,
  REF_LABEL,
  type MedAnchorMode,
} from './MedAnchorChips';
import { TimeText } from '../../ui/TimeText';

export type { MedAnchorMode };

export interface MedAnchorPickerProps {
  anchorCtx: MedAnchorContext;
  prayerPreBuffer: number;
  mode: MedAnchorMode;
  existingTimes24?: readonly string[];
  maxDoses?: number;
  language?: AppLanguage;
  onAddAnchoredDose: (time24: string, anchor: MedDoseAnchor) => void;
  onModeChange: (mode: MedAnchorMode) => void;
  fixedContent?: React.ReactNode;
  className?: string;
}

/** Zero-typing GUI for selecting a fixed time or prayer/sleep/wake-anchored medication dose. */
export const MedAnchorPicker: React.FC<MedAnchorPickerProps> = ({
  anchorCtx,
  prayerPreBuffer,
  mode,
  existingTimes24 = [],
  maxDoses = 6,
  language = 'ar',
  onAddAnchoredDose,
  onModeChange,
  fixedContent,
  className = '',
}) => {
  const [prayerRef, setPrayerRef] = useState<PrayerRef>('dhuhr');
  const [prayerEdge, setPrayerEdge] = useState<'before' | 'after'>('after');
  const [offsetMin, setOffsetMin] = useState<number>(15);
  const effectiveEdge: 'before' | 'after' =
    mode === 'sleep' ? 'before' : mode === 'wake' ? 'after' : prayerEdge;
  const effectiveRef: MedAnchorRef =
    mode === 'sleep' ? 'sleep' : mode === 'wake' ? 'wake' : prayerRef;
  const minAllowedOffset = mode === 'prayer' && effectiveEdge === 'before' ? prayerPreBuffer : 5;
  const effectiveOffset = offsetMin >= minAllowedOffset ? offsetMin : OFFSETS.find((o) => o >= minAllowedOffset);
  const anchor: MedDoseAnchor | null = mode === 'fixed' || effectiveOffset === undefined ? null
    : { ref: effectiveRef, edge: effectiveEdge, offsetMin: effectiveOffset };
  const rawMin = anchor ? resolveMedAnchorMinutes(anchor, anchorCtx) : null;
  const collision = rawMin !== null && (mode === 'wake' || mode === 'sleep')
    ? resolveMedPrayerCollision(rawMin, anchorCtx)
    : null;
  const prayer = collision?.collidedPrayer;
  const time12 = (min: number) => formatTime24To12h(minToT24(min), language);
  const resolvedTime12 = rawMin === null ? null : time12(collision?.resolvedMin ?? rawMin);
  const occupied = new Set(existingTimes24.map(t24ToMin));
  const canUseMinute = (minute: number | null) =>
    minute !== null && !occupied.has(minute) && existingTimes24.length < maxDoses;
  const canAdd = canUseMinute(rawMin) && canUseMinute(collision?.resolvedMin ?? rawMin);

  const add = (next: MedDoseAnchor | null) => {
    if (!next) return;
    const minute = resolveMedAnchorMinutes(next, anchorCtx);
    if (minute === null || !canUseMinute(minute) || (next === anchor && !canAdd)) return;
    haptic('click');
    onAddAnchoredDose(minToT24(minute), next);
  };

  const selectMode = (next: MedAnchorMode) => {
    haptic('tick');
    onModeChange(next);
  };

  return (
    <div dir="rtl" className={`space-y-3 [letter-spacing:0] ${className}`.trim()}>
      <AnchorModeTabs mode={mode} onSelect={selectMode} />
      <FormSection view={mode}>
      {mode === 'fixed' ? (
        fixedContent ?? (
          <p className="rounded-xl border border-hairline bg-[var(--bg-surface)] px-3 py-3 dr-phone-meta text-xs text-[var(--text-muted)]">
            اختر وقتاً ثابتاً من شريط اليوم
          </p>
        )
      ) : (
        <div className="space-y-3 rounded-2xl border border-hairline bg-[var(--bg-surface)] p-3">
          <div className="min-w-0">
          <MedAnchorChipControls
            mode={mode}
            prayerRef={prayerRef}
            effectiveEdge={effectiveEdge}
            minAllowedOffset={minAllowedOffset}
            effectiveOffset={effectiveOffset}
            onSelectPrayer={setPrayerRef}
            onSelectEdge={setPrayerEdge}
            onSelectOffset={setOffsetMin}
          />
          <FormSection show={!!collision && !!prayer && prayer !== 'sunrise'}>
          {collision && prayer && prayer !== 'sunrise' && (
            <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-2 dr-phone-body text-sm text-ink">
              <p>
                يتعارض مع {REF_LABEL[prayer]} · الموعد المقترح {prayerSideLabel(prayer, collision.chosenSide)}{' '}
                <TimeText className="font-mono-tabular" value={resolvedTime12 ?? ''} />
              </p>
              <PrayerEdgeChoices
                prayer={prayer}
                primary={collision.chosenSide}
                options={{
                  before: { time: time12(collision.beforeMin), disabled: !canUseMinute(collision.beforeMin) },
                  after: { time: time12(collision.afterMin), disabled: !canUseMinute(collision.afterMin) },
                }}
                onChoose={(side: PrayerSide) => add(medPrayerEdgeAnchor(prayer, side, anchorCtx))}
              />
            </div>
          )}
          </FormSection>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-hairline">
            <div className="min-w-0 dr-phone-meta text-xs text-[var(--text-muted)] truncate">
              {anchor && resolvedTime12 ? (
                <>
                  {effectiveEdge === 'before' ? 'قبل' : 'بعد'} {REF_LABEL[effectiveRef]}{' '}
                  <bdi dir="ltr" className="font-mono-tabular">{effectiveOffset}</bdi> د ·{' '}
                  <TimeText className="font-mono-tabular font-semibold text-[var(--dr-aqua)]" value={resolvedTime12 ?? ''} />
                  <span> اليوم</span>
                </>
              ) : (
                <span className="text-[var(--text-muted)]">تعذر حساب الوقت اليوم</span>
              )}
            </div>
            <button
              type="button"
              disabled={!canAdd}
              onClick={() => add(anchor)}
              className="dr-press min-h-[44px] shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)] dr-phone-meta text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus strokeWidth={2} className="w-4 h-4 shrink-0" />
              <span>{collision ? 'أضف في الموعد المقترح' : 'أضف'}</span>
            </button>
          </div>
        </div>
      )}
      </FormSection>
    </div>
  );
};
