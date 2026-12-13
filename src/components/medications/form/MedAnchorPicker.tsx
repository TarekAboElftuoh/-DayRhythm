import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { AppLanguage, MedAnchorRef, MedDoseAnchor } from '../../../types/dayrhythm';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { PRAYER_DURATION_LABELS_AR } from '../../../engines/prayer/prayerWindows';
import { medPrayerEdgeAnchor, resolveMedAnchorMinutes, resolveMedPrayerCollision, type MedAnchorContext } from '../../../engines/rhythm/medAnchorEdge';
import { haptic } from '../../../services/hapticBridge';
import { minToT24, t24ToMin } from '../../dashboard/medLockedAnchors';
import { PrayerEdgeChoices, prayerSideLabel, type PrayerRef, type PrayerSide } from './ConflictPill';
export type MedAnchorMode = 'fixed' | 'prayer' | 'sleep' | 'wake';
const MODES: ReadonlyArray<{ id: MedAnchorMode; labelAr: string }> = [
  { id: 'fixed', labelAr: 'ثابت' },
  { id: 'prayer', labelAr: 'صلاة' },
  { id: 'sleep', labelAr: 'نوم' },
  { id: 'wake', labelAr: 'استيقاظ' },
];
const PRAYERS: readonly PrayerRef[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const OFFSETS = [5, 10, 15, 20, 30, 45, 60] as const;
const REF_LABEL = { ...PRAYER_DURATION_LABELS_AR, sleep: 'النوم', wake: 'الاستيقاظ' };
const ACTIVE_CLS =
  'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] font-semibold';
const IDLE_CLS =
  'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--dr-aqua)]/40';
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
  const collision = rawMin !== null && (mode === 'wake' || mode === 'sleep') ? resolveMedPrayerCollision(rawMin, anchorCtx) : null;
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
      <div
        role="tablist"
        aria-label="طريقة تحديد وقت الجرعة"
        className="grid grid-cols-4 gap-2 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] p-1"
      >
        {MODES.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              data-anchor-mode={m.id}
              aria-selected={active}
              onClick={() => selectMode(m.id)}
              className={`min-h-[44px] min-w-[44px] rounded-xl border text-xs cursor-pointer transition-colors ${
                active ? ACTIVE_CLS : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {m.labelAr}
            </button>
          );
        })}
      </div>
      {mode === 'fixed' ? (
        fixedContent ?? (
          <p className="rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-3 text-xs text-[var(--text-muted)]">
            اختر وقتاً ثابتاً من شريط اليوم
          </p>
        )
      ) : (
        <div className="space-y-3 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] p-3">
          {mode === 'prayer' && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="اختر الصلاة">
              {PRAYERS.map((ref) => {
                const active = prayerRef === ref;
                return (
                  <button
                    key={ref}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      haptic('tick');
                      setPrayerRef(ref);
                    }}
                    className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border text-xs cursor-pointer transition-colors ${active ? ACTIVE_CLS : IDLE_CLS}`}
                  >
                    {REF_LABEL[ref]}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="ترتيب الجرعة">
            {mode === 'prayer' ? (
              (['before', 'after'] as const).map((edge) => {
                const active = effectiveEdge === edge;
                return (
                  <button
                    key={edge}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      haptic('tick');
                      setPrayerEdge(edge);
                    }}
                    className={`min-h-[44px] min-w-[44px] px-4 rounded-xl border text-xs cursor-pointer transition-colors ${active ? ACTIVE_CLS : IDLE_CLS}`}
                  >
                    {edge === 'before' ? 'قبل' : 'بعد'}
                  </button>
                );
              })
            ) : (
              <span className={`min-h-[44px] inline-flex items-center px-4 rounded-xl border text-xs ${ACTIVE_CLS}`}>
                {mode === 'sleep' ? 'قبل النوم' : 'بعد الاستيقاظ'}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="المدة بالدقائق">
            {OFFSETS.map((off) => {
              const disabled = off < minAllowedOffset;
              const active = !disabled && effectiveOffset === off;
              return (
                <button
                  key={off}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => {
                    if (disabled) return;
                    haptic('tick');
                    setOffsetMin(off);
                  }}
                  className={`min-h-[44px] min-w-[52px] px-3 rounded-xl border text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors ${
                    active ? ACTIVE_CLS : IDLE_CLS
                  }`}
                >
                  <bdi dir="ltr" className="font-mono-tabular">
                    {off}
                  </bdi> د
                </button>
              );
            })}
          </div>
          {collision && prayer && prayer !== 'sunrise' && (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2 text-sm text-[var(--text-primary)]">
              <p>
                يتعارض مع {REF_LABEL[prayer]} · الموعد المقترح {prayerSideLabel(prayer, collision.chosenSide)}{' '}
                <bdi dir="ltr" className="font-mono-tabular">{resolvedTime12}</bdi>
              </p>
              <PrayerEdgeChoices prayer={prayer} primary={collision.chosenSide} options={{
                before: { time: time12(collision.beforeMin), disabled: !canUseMinute(collision.beforeMin) },
                after: { time: time12(collision.afterMin), disabled: !canUseMinute(collision.afterMin) },
              }} onChoose={(side: PrayerSide) => add(medPrayerEdgeAnchor(prayer, side, anchorCtx))} />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
            <div className="min-w-0 text-xs text-[var(--text-muted)] truncate">
              {anchor && resolvedTime12 ? (
                <>
                  {effectiveEdge === 'before' ? 'قبل' : 'بعد'} {REF_LABEL[effectiveRef]}{' '}
                  <bdi dir="ltr" className="font-mono-tabular">{effectiveOffset}</bdi> د ·{' '}
                  <bdi dir="ltr" className="font-mono-tabular font-semibold text-[var(--dr-aqua)]">
                    {resolvedTime12}
                  </bdi>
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
              className="min-h-[44px] shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Plus strokeWidth={2} className="w-4 h-4 shrink-0" />
              <span>{collision ? 'أضف في الموعد المقترح' : 'أضف'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
