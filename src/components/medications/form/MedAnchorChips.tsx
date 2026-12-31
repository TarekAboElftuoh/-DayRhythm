import { CHOICE_OFF, CHOICE_ON } from '../../ui/choiceStyles';
import { SEGMENT_TRACK, SegmentButton } from '../../ui/SegmentButton';
import React from 'react';
import { PRAYER_DURATION_LABELS_AR } from '../../../engines/prayer/prayerWindows';
import { haptic } from '../../../services/hapticBridge';
import type { PrayerRef } from './ConflictPill';

export type MedAnchorMode = 'fixed' | 'prayer' | 'sleep' | 'wake';

export const MODES: ReadonlyArray<{ id: MedAnchorMode; labelAr: string }> = [
  { id: 'fixed', labelAr: 'ثابت' },
  { id: 'prayer', labelAr: 'صلاة' },
  { id: 'sleep', labelAr: 'نوم' },
  { id: 'wake', labelAr: 'استيقاظ' },
];

export const PRAYERS: readonly PrayerRef[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const OFFSETS = [5, 10, 15, 20, 30, 45, 60] as const;
export const REF_LABEL = { ...PRAYER_DURATION_LABELS_AR, sleep: 'النوم', wake: 'الاستيقاظ' };

export const ACTIVE_CLS = CHOICE_ON;
export const IDLE_CLS = CHOICE_OFF;

export const AnchorModeTabs: React.FC<{
  mode: MedAnchorMode;
  onSelect: (mode: MedAnchorMode) => void;
}> = ({ mode, onSelect }) => (
  <div
    role="tablist"
    aria-label="طريقة تحديد وقت الجرعة"
    className={SEGMENT_TRACK}
  >
    {MODES.map((m) => {
      const active = mode === m.id;
      return (
        <SegmentButton
          key={m.id}
          active={active}
          layoutId="med-anchor-mode"
          role="tab"
          data-anchor-mode={m.id}
          aria-selected={active}
          onClick={() => onSelect(m.id)}
        >
          {m.labelAr}
        </SegmentButton>
      );
    })}
  </div>
);

export const MedAnchorChipControls: React.FC<{
  mode: Exclude<MedAnchorMode, 'fixed'>;
  prayerRef: PrayerRef;
  effectiveEdge: 'before' | 'after';
  minAllowedOffset: number;
  effectiveOffset: number | undefined;
  onSelectPrayer: (ref: PrayerRef) => void;
  onSelectEdge: (edge: 'before' | 'after') => void;
  onSelectOffset: (off: number) => void;
}> = ({
  mode,
  prayerRef,
  effectiveEdge,
  minAllowedOffset,
  effectiveOffset,
  onSelectPrayer,
  onSelectEdge,
  onSelectOffset,
}) => (
  <>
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
                onSelectPrayer(ref);
              }}
              className={`dr-press min-h-[44px] min-w-[44px] px-3 rounded-xl border dr-phone-meta text-xs cursor-pointer ${active ? ACTIVE_CLS : IDLE_CLS}`}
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
                onSelectEdge(edge);
              }}
              className={`dr-press min-h-[44px] min-w-[44px] px-4 rounded-xl border dr-phone-meta text-xs cursor-pointer ${active ? ACTIVE_CLS : IDLE_CLS}`}
            >
              {edge === 'before' ? 'قبل' : 'بعد'}
            </button>
          );
        })
      ) : (
        <span className={`min-h-[44px] inline-flex items-center px-4 rounded-xl border dr-phone-meta text-xs ${ACTIVE_CLS}`}>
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
              onSelectOffset(off);
            }}
            className={`dr-press min-h-[44px] min-w-[52px] px-3 rounded-xl border dr-phone-meta text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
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
  </>
);
