import React, { useState } from 'react';
import { Compass, X } from 'lucide-react';
import type { PrayerAnchor, PrayerAnchorRef } from '../../../types/rhythm/waveOne';
import { formatTime24To12h } from '../../../engines/prayer/formatting';
import { PRAYER_DURATION_LABELS_AR } from '../../../engines/prayer/prayerWindows';
import {
  formatPrayerAnchorAr,
  PRAYER_ANCHOR_OFFSETS,
  PRAYER_ANCHOR_REFS,
  resolvePrayerAnchorTime24,
  type PrayerAnchorContext,
} from '../../../engines/rhythm/prayerAnchorResolver';
import { haptic } from '../../../services/hapticBridge';

export interface TaskPrayerAnchorPickerProps {
  value: PrayerAnchor | null | undefined;
  prayerCtx?: PrayerAnchorContext;
  onChange: (anchor: PrayerAnchor | null, resolvedTime24?: string) => void;
}

const ACTIVE_CLS =
  'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] font-semibold [html.theme-sun_&]:border-[#0a7a61]/60 [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a6650]!';
const IDLE_CLS =
  'border-white/10 bg-black text-zinc-200 hover:border-[var(--dr-aqua)]/40 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-white [html.theme-sun_&]:text-zinc-800';

/** Optional RTL Arabic prayer-relative anchor selector ("قبل / بعد صلاة ...") inside TaskSheetModal. */
export const TaskPrayerAnchorPicker: React.FC<TaskPrayerAnchorPickerProps> = ({ value, prayerCtx, onChange }) => {
  const [open, setOpen] = useState(Boolean(value));
  const current: PrayerAnchor = value ?? { ref: 'fajr', edge: 'after', offsetMin: 15 };
  const resolved24 = prayerCtx ? resolvePrayerAnchorTime24(current, prayerCtx) : null;
  const resolved12 = resolved24 ? formatTime24To12h(resolved24, 'ar') : null;

  const commit = (next: PrayerAnchor) => {
    haptic('tick');
    const t24 = prayerCtx ? resolvePrayerAnchorTime24(next, prayerCtx) ?? undefined : undefined;
    onChange(next, t24);
  };

  const toggleOpen = () => {
    haptic('tick');
    if (!open && !value) {
      setOpen(true);
      commit(current);
    } else {
      setOpen((v) => !v);
    }
  };

  const clear = () => {
    haptic('click');
    onChange(null);
    setOpen(false);
  };

  return (
    <div dir="rtl" className="space-y-2 [letter-spacing:0]">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={toggleOpen}
          className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs cursor-pointer transition-colors ${
            value ? ACTIVE_CLS : IDLE_CLS
          }`}
        >
          <Compass strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{value ? formatPrayerAnchorAr(value) : 'ربط بصلاة (اختياري)'}</span>
        </button>
        {value && (
          <button
            type="button"
            onClick={clear}
            aria-label="إزالة ربط الصلاة"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-white/10 bg-[#18181B] text-zinc-400 hover:text-white cursor-pointer transition-colors"
          >
            <X strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div className="space-y-2 rounded-2xl border border-white/10 bg-[#18181B] p-2.5 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03]">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="قبل أو بعد الصلاة">
            {(['before', 'after'] as const).map((edge) => (
              <button
                key={edge}
                type="button"
                aria-pressed={current.edge === edge}
                onClick={() => commit({ ...current, edge })}
                className={`min-h-[44px] min-w-[52px] rounded-xl border px-3 text-xs cursor-pointer transition-colors ${
                  current.edge === edge ? ACTIVE_CLS : IDLE_CLS
                }`}
              >
                {edge === 'before' ? 'قبل' : 'بعد'}
              </button>
            ))}
            {resolved12 && (
              <span className="ms-auto text-xs text-zinc-400">
                اليوم{' '}
                <bdi dir="ltr" className="font-mono-tabular font-semibold text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0a7a61]">
                  {resolved12}
                </bdi>
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="اختر الصلاة">
            {PRAYER_ANCHOR_REFS.map((ref: PrayerAnchorRef) => (
              <button
                key={ref}
                type="button"
                aria-pressed={current.ref === ref}
                onClick={() => commit({ ...current, ref })}
                className={`min-h-[44px] min-w-[44px] rounded-xl border px-2.5 text-xs cursor-pointer transition-colors ${
                  current.ref === ref ? ACTIVE_CLS : IDLE_CLS
                }`}
              >
                {PRAYER_DURATION_LABELS_AR[ref]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="الفارق بالدقائق">
            {PRAYER_ANCHOR_OFFSETS.map((off) => (
              <button
                key={off}
                type="button"
                aria-pressed={current.offsetMin === off}
                onClick={() => commit({ ...current, offsetMin: off })}
                className={`min-h-[44px] min-w-[46px] rounded-xl border px-2 text-xs cursor-pointer transition-colors ${
                  current.offsetMin === off ? ACTIVE_CLS : IDLE_CLS
                }`}
              >
                {off === 0 ? 'مباشرة' : <><bdi dir="ltr" className="font-mono-tabular">{off}</bdi> د</>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
