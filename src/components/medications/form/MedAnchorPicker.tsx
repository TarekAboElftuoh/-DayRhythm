import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { AppLanguage, MedAnchorRef, MedDoseAnchor } from '../../../types/dayrhythm';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { PRAYER_DURATION_LABELS_AR } from '../../../engines/prayer/prayerWindows';
import { medPrayerEdgeAnchor, resolveMedAnchorMinutes, resolveMedPrayerCollision, type MedAnchorContext } from '../../../engines/rhythm/medAnchorEdge';
import { haptic } from '../../../services/hapticBridge';
import { minToT24 } from '../../dashboard/medLockedAnchors';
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
  'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] [html.theme-sun_&]:border-[#0a7a61]/60 [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a6650]! font-semibold';
const IDLE_CLS =
  'border-white/10 bg-black/60 text-[var(--text-primary)] hover:border-[var(--dr-aqua)]/40 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-white [html.theme-sun_&]:hover:border-[#0a7a61]/40';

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
  const effectiveOffset =
    offsetMin >= minAllowedOffset ? offsetMin : (OFFSETS.find((o) => o >= minAllowedOffset) ?? 60);

  const anchor: MedDoseAnchor | null = mode === 'fixed' ? null
    : { ref: effectiveRef, edge: effectiveEdge, offsetMin: effectiveOffset };
  const rawMin = anchor ? resolveMedAnchorMinutes(anchor, anchorCtx) : null;
  const collision = rawMin !== null && (mode === 'wake' || mode === 'sleep') ? resolveMedPrayerCollision(rawMin, anchorCtx) : null;
  const prayer = collision?.collidedPrayer;
  const time12 = (min: number) => formatTime24To12h(minToT24(min), language);
  const doseKey = rawMin === null ? null : minToT24(rawMin);
  const resolvedTime12 = rawMin === null ? null : time12(collision?.resolvedMin ?? rawMin);
  const canAdd = doseKey !== null && !existingTimes24.includes(doseKey) && existingTimes24.length < maxDoses;
  const add = (next: MedDoseAnchor | null) => {
    if (!canAdd || !doseKey || !next) return;
    haptic('click');
    onAddAnchoredDose(doseKey, next);
  };

  const selectMode = (next: MedAnchorMode) => {
    haptic('tick');
    onModeChange(next);
  };

  return (
    <div dir="rtl" className={`space-y-3 [letter-spacing:0] ${className}`.trim()}>
      <div
        role="tablist"
        aria-label="نمط ميعاد الجرعة"
        className="grid grid-cols-4 gap-1.5 rounded-2xl border border-white/10 bg-[#18181B]/70 p-1 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03]"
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
          <p className="rounded-xl border border-white/10 bg-[#18181B]/50 px-3 py-2.5 text-xs text-[var(--text-muted)] [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03]">
            اختر وقتاً ثابتاً من شريط اليوم بالأسفل
          </p>
        )
      ) : (
        <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#18181B]/60 p-3 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03]">
          {mode === 'prayer' && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="اختر الصلاة">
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

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="قبل أو بعد">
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
                    className={`min-h-[44px] min-w-[44px] px-3.5 rounded-xl border text-xs cursor-pointer transition-colors ${active ? ACTIVE_CLS : IDLE_CLS}`}
                  >
                    {edge === 'before' ? 'قبل' : 'بعد'}
                  </button>
                );
              })
            ) : (
              <span className={`min-h-[44px] inline-flex items-center px-3.5 rounded-xl border text-xs ${ACTIVE_CLS}`}>
                {mode === 'sleep' ? 'قبل النوم' : 'بعد الاستيقاظ'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="المدة بالدقائق">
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
                  className={`min-h-[44px] min-w-[52px] px-2.5 rounded-xl border text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors ${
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
                يتعارض مع {REF_LABEL[prayer]} ← ترحيل ذكي: {prayerSideLabel(prayer, collision.chosenSide)}{' '}
                <bdi dir="ltr" className="font-mono-tabular">{resolvedTime12}</bdi>
              </p>
              <PrayerEdgeChoices prayer={prayer} primary={collision.chosenSide} options={{
                before: { time: time12(collision.beforeMin), disabled: !canAdd },
                after: { time: time12(collision.afterMin), disabled: !canAdd },
              }} onChoose={(side: PrayerSide) => add(medPrayerEdgeAnchor(prayer, side, anchorCtx))} />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 [html.theme-sun_&]:border-black/10">
            <div className="min-w-0 text-xs text-[var(--text-muted)] truncate">
              {anchor && resolvedTime12 ? (
                <>
                  {effectiveEdge === 'before' ? 'قبل' : 'بعد'} {REF_LABEL[effectiveRef]}{' '}
                  <bdi dir="ltr" className="font-mono-tabular">{effectiveOffset}</bdi> د ·{' '}
                  <bdi dir="ltr" className="font-mono-tabular font-semibold text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0a7a61]">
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
              className="min-h-[44px] shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] [html.theme-sun_&]:border-[#0a7a61]/50 [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a6650]! text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Plus strokeWidth={2} className="w-4 h-4 shrink-0" />
              <span>{collision ? 'أضف مع الترحيل الذكي' : 'أضف'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
