import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type {
  AppLanguage,
  DailyRhythmPlan,
  LifeProfile,
  MedAnchorRef,
  MedDoseAnchor,
  PrayerTimeItem,
} from '../../../types/dayrhythm';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { prayerPreBuffer } from '../../../engines/prayer/prayerGuard';
import type { PrayerWindowProfile } from '../../../engines/prayer/prayerWindows';
import { resolveMedAnchorMinutes } from '../../../engines/rhythm/medAnchorEdge';
import { haptic } from '../../../services/hapticBridge';
import { minToT24 } from '../../dashboard/medLockedAnchors';

export type MedAnchorMode = 'fixed' | 'prayer' | 'sleep' | 'wake';
type PrayerRef = Extract<MedAnchorRef, 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'>;

const MODES: ReadonlyArray<{ id: MedAnchorMode; labelAr: string }> = [
  { id: 'fixed', labelAr: 'ثابت' },
  { id: 'prayer', labelAr: 'صلاة' },
  { id: 'sleep', labelAr: 'نوم' },
  { id: 'wake', labelAr: 'استيقاظ' },
];

const PRAYERS: ReadonlyArray<{ id: PrayerRef; labelAr: string }> = [
  { id: 'fajr', labelAr: 'الفجر' },
  { id: 'dhuhr', labelAr: 'الظهر' },
  { id: 'asr', labelAr: 'العصر' },
  { id: 'maghrib', labelAr: 'المغرب' },
  { id: 'isha', labelAr: 'العشاء' },
];

const OFFSETS = [5, 10, 15, 30, 45, 60] as const;

const REF_LABEL: Record<MedAnchorRef, string> = {
  fajr: 'الفجر',
  dhuhr: 'الظهر',
  asr: 'العصر',
  maghrib: 'المغرب',
  isha: 'العشاء',
  sleep: 'النوم',
  wake: 'الاستيقاظ',
};

const ACTIVE_CLS =
  'border-[#7FFFD4]/60 bg-[#7FFFD4]/15 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/60 [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a7a61] font-semibold';
const IDLE_CLS =
  'border-white/10 bg-black/60 text-[var(--text-primary)] hover:border-[#7FFFD4]/40 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-white [html.theme-sun_&]:hover:border-[#0a7a61]/40';

export interface MedAnchorPickerProps {
  prayers: ReadonlyArray<Pick<PrayerTimeItem, 'id' | 'adhanMinutes' | 'isObligatory'>>;
  plan: Pick<DailyRhythmPlan, 'dayStartMin' | 'bedtimeMin' | 'weekday'>;
  profile?: PrayerWindowProfile & Partial<Pick<LifeProfile, 'adhanLeadMinutes'>>;
  existingTimes24?: readonly string[];
  maxDoses?: number;
  language?: AppLanguage;
  onAddAnchoredDose: (time24: string, anchor: MedDoseAnchor) => void;
  onModeChange?: (mode: MedAnchorMode) => void;
  fixedContent?: React.ReactNode;
  className?: string;
}

/** Zero-typing GUI for selecting a fixed time or prayer/sleep/wake-anchored medication dose. */
export const MedAnchorPicker: React.FC<MedAnchorPickerProps> = ({
  prayers,
  plan,
  profile,
  existingTimes24 = [],
  maxDoses = 6,
  language = 'ar',
  onAddAnchoredDose,
  onModeChange,
  fixedContent,
  className = '',
}) => {
  const [mode, setMode] = useState<MedAnchorMode>('prayer');
  const [prayerRef, setPrayerRef] = useState<PrayerRef>('dhuhr');
  const [prayerEdge, setPrayerEdge] = useState<'before' | 'after'>('after');
  const [offsetMin, setOffsetMin] = useState<number>(15);

  const preBuffer = prayerPreBuffer(
    profile?.adhanLeadMinutes !== undefined ? { adhanLeadMinutes: profile.adhanLeadMinutes } : undefined
  );
  const effectiveEdge: 'before' | 'after' =
    mode === 'sleep' ? 'before' : mode === 'wake' ? 'after' : prayerEdge;
  const effectiveRef: MedAnchorRef =
    mode === 'sleep' ? 'sleep' : mode === 'wake' ? 'wake' : prayerRef;
  const minAllowedOffset = mode === 'prayer' && effectiveEdge === 'before' ? preBuffer : 5;
  const effectiveOffset =
    offsetMin >= minAllowedOffset ? offsetMin : (OFFSETS.find((o) => o >= minAllowedOffset) ?? 60);

  const anchor: MedDoseAnchor | null = useMemo(() => {
    if (mode === 'fixed') return null;
    return { ref: effectiveRef, edge: effectiveEdge, offsetMin: effectiveOffset };
  }, [mode, effectiveRef, effectiveEdge, effectiveOffset]);

  const resolvedMin = useMemo(
    () => (anchor ? resolveMedAnchorMinutes(anchor, { prayers, plan, profile }) : null),
    [anchor, prayers, plan, profile]
  );
  const resolvedTime24 = resolvedMin !== null ? minToT24(resolvedMin) : null;
  const resolvedTime12 = resolvedTime24 ? formatTime24To12h(resolvedTime24, language) : null;

  const alreadyAdded = resolvedTime24 !== null && existingTimes24.includes(resolvedTime24);
  const atLimit = existingTimes24.length >= maxDoses;
  const canAdd = anchor !== null && resolvedTime24 !== null && !alreadyAdded && !atLimit;

  const selectMode = (next: MedAnchorMode) => {
    haptic('tick');
    setMode(next);
    onModeChange?.(next);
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
              aria-selected={active}
              onClick={() => selectMode(m.id)}
              className={`min-h-[44px] rounded-xl border text-xs cursor-pointer transition-colors ${
                active ? ACTIVE_CLS : 'border-transparent text-zinc-400 hover:text-[var(--text-primary)] [html.theme-sun_&]:text-zinc-600'
              }`}
            >
              {m.labelAr}
            </button>
          );
        })}
      </div>

      {mode === 'fixed' ? (
        fixedContent ?? (
          <p className="rounded-xl border border-white/10 bg-[#18181B]/50 px-3 py-2.5 text-xs text-zinc-400 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03] [html.theme-sun_&]:text-zinc-600">
            اختر وقتاً ثابتاً من شريط اليوم بالأسفل
          </p>
        )
      ) : (
        <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#18181B]/60 p-3 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03]">
          {mode === 'prayer' && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="اختر الصلاة">
              {PRAYERS.map((p) => {
                const active = prayerRef === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      haptic('tick');
                      setPrayerRef(p.id);
                    }}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs cursor-pointer transition-colors ${active ? ACTIVE_CLS : IDLE_CLS}`}
                  >
                    {p.labelAr}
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
                    className={`min-h-[44px] px-3.5 rounded-xl border text-xs cursor-pointer transition-colors ${active ? ACTIVE_CLS : IDLE_CLS}`}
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
                    {off} د
                  </bdi>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 [html.theme-sun_&]:border-black/10">
            <div className="min-w-0 text-xs text-zinc-300 [html.theme-sun_&]:text-zinc-700 truncate">
              {anchor && resolvedTime12 ? (
                <>
                  <span>
                    {effectiveEdge === 'before' ? 'قبل' : 'بعد'} {REF_LABEL[effectiveRef]}{' '}
                  </span>
                  <bdi dir="ltr" className="font-mono-tabular">
                    {effectiveOffset} د
                  </bdi>
                  <span> · </span>
                  <bdi dir="ltr" className="font-mono-tabular font-semibold text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61]">
                    {resolvedTime12}
                  </bdi>
                  <span> اليوم</span>
                </>
              ) : (
                <span className="text-zinc-500">تعذر حساب الوقت اليوم</span>
              )}
            </div>

            <button
              type="button"
              disabled={!canAdd}
              onClick={() => {
                if (!canAdd || !anchor || !resolvedTime24) return;
                haptic('click');
                onAddAnchoredDose(resolvedTime24, anchor);
              }}
              className="min-h-[44px] shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#7FFFD4]/50 bg-[#7FFFD4]/15 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/50 [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a7a61] text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Plus strokeWidth={2} className="w-4 h-4 shrink-0" />
              <span>أضف</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
