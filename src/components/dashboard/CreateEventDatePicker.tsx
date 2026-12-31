import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { useModalMotion } from '../ui/modalMotion';
import { formatShortDateAr } from '../../utils/shortDateAr';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { eventSheetBorder, eventSheetSurface } from '../eventSheet/eventSheetTokens';

const WEEKDAYS = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];
const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('ar-u-nu-latn', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, i, 1))));

type DatePickerTone = 'default' | 'aqua';

/** Lightweight popover calendar: no native date input, no focus trap. Values are YYYY-MM-DD. */
export const CreateEventDatePicker: React.FC<{
  value: string;
  todayIso: string;
  onPick: (iso: string) => void;
  label?: string;
  /** Retained for caller compatibility; always uses theme-aware AMOLED + Sun tokens. */
  tone?: DatePickerTone;
}> = ({ value, todayIso, onPick, label }) => {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) });
  const motion = useModalMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  useBackPressHandler(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // keep the host sheet (and its draft) open
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const shift = (delta: number) =>
    setView((v) => {
      const t = v.m - 1 + delta;
      return { y: v.y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 + 1 };
    });

  const firstDow = new Date(Date.UTC(view.y, view.m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(view.y, view.m, 0)).getUTCDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: firstDow }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const curYear = Number(todayIso.slice(0, 4));
  const scrubCls =
    `flex min-h-[44px] flex-1 cursor-ew-resize items-center justify-center rounded-xl dr-phone-body text-sm font-bold text-ink ${eventSheetBorder} ${eventSheetSurface}`;
  const navBtnCls =
    'dr-press dr-press--chip min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-ink cursor-pointer';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!open) setView({ y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) });
          setOpen((o) => !o);
        }}
        className="dr-press dr-press--chip flex h-full min-h-[44px] w-full items-center justify-center gap-1 rounded-xl border border-hairline bg-well px-2 py-1.5 dr-phone-meta text-xs font-mono-tabular text-[var(--text-muted)] hover:text-ink cursor-pointer"
      >
        <Calendar strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
        <span>{label ?? formatShortDateAr(value, curYear)}</span>
      </button>

      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
        {open && <m.div key="date-picker" {...motion.backdrop} className="fixed inset-0 z-[300] flex items-center justify-center bg-[var(--backdrop-scrim)] p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <m.div
            {...motion.panel}
            role="dialog"
            aria-modal="true"
            aria-label="اختر تاريخ"
            dir="rtl"
            className={`glass-card w-full max-w-[352px] max-h-[90vh] overflow-y-auto rounded-2xl border bg-none text-ink p-3 ${eventSheetBorder} ${eventSheetSurface}`}
          >
            <div className="mb-2 flex items-center gap-1.5">
              <button type="button" aria-label="الشهر السابق" onClick={() => shift(-1)} className={navBtnCls}>
                <ChevronRight strokeWidth={1.75} className="w-4 h-4" />
              </button>
              <ScrubTrack
                aria-label="الشهر" aria-valuetext={MONTHS[view.m - 1]} value={view.m} min={1} max={12} step={1}
                onChange={(m) => setView((v) => ({ ...v, m }))} className={scrubCls}
              >
                <span className="pointer-events-none">{MONTHS[view.m - 1]}</span>
              </ScrubTrack>
              <ScrubTrack
                aria-label="السنة" value={view.y} min={Math.min(curYear - 1, view.y)} max={Math.max(curYear + 9, view.y)} step={1}
                onChange={(y) => setView((v) => ({ ...v, y }))} className={`${scrubCls} font-mono-tabular`}
              >
                <span className="pointer-events-none">{view.y}</span>
              </ScrubTrack>
              <button type="button" aria-label="الشهر التالي" onClick={() => shift(1)} className={navBtnCls}>
                <ChevronLeft strokeWidth={1.75} className="w-4 h-4" />
              </button>
            </div>
            <div className="mb-1 grid grid-cols-7 gap-0.5 text-center dr-phone-meta text-xs text-[var(--text-muted)]">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {cells.map((day, i) => {
                if (!day) return <span key={`pad-${i}`} />;
                const iso = `${view.y}-${pad(view.m)}-${pad(day)}`;
                const selected = iso === value;
                const isToday = iso === todayIso;
                return (
                  <button
                    key={iso}
                    type="button"
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => {
                      onPick(iso);
                      setOpen(false);
                    }}
                    className={`dr-press dr-press--chip min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl dr-phone-body text-sm font-mono-tabular cursor-pointer ${
                      selected
                        ? 'border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] font-bold'
                        : isToday
                          ? `border font-bold text-ink ${eventSheetBorder}`
                          : 'text-[var(--text-muted)] hover:text-ink'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </m.div>
        </m.div>}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
};
