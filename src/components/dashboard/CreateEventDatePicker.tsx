import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { useBackPressHandler } from '../../utils/useBackPressHandler';

const WEEKDAYS = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];
const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('ar-u-nu-latn', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, i, 1))));

const TONES = {
  default: {
    trigger: 'border-white/[0.07] bg-black text-zinc-200',
    panel: 'border-white/[0.07] bg-black',
    nav: 'text-zinc-400 hover:text-white hover:bg-white/10',
    head: 'text-zinc-500',
    scrub: 'text-white',
    day: 'text-zinc-300 hover:bg-white/10',
  },
  aqua: {
    trigger: 'border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] text-[var(--text-primary)]',
    panel: 'aqua-sheet border-[var(--border-subtle)] bg-[var(--bg-canvas)]',
    nav: 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-primary)]/10',
    head: 'text-[var(--text-muted)]',
    scrub: 'text-[var(--text-primary)]',
    day: 'text-[var(--text-primary)] hover:bg-[var(--accent-primary)]/10',
  },
} as const;

/** Lightweight popover calendar: no native date input, no focus trap. Values are YYYY-MM-DD. */
export const CreateEventDatePicker: React.FC<{
  value: string;
  todayIso: string;
  onPick: (iso: string) => void;
  label?: string;
  /** 'aqua' on the Event and Task sheets; the popover is portaled, so no CSS scope reaches it. */
  tone?: keyof typeof TONES;
}> = ({ value, todayIso, onPick, label, tone = 'default' }) => {
  const t = TONES[tone];
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) });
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
  const selYear = Number(value.slice(0, 4));
  const scrubCls = `flex min-h-[40px] flex-1 cursor-ew-resize items-center justify-center rounded-xl text-sm font-bold ${t.scrub} focus-visible:border-[var(--dr-aqua)] focus-visible:outline-none`;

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
        className={`flex h-full w-full items-center justify-center gap-1 rounded-xl border ${t.trigger} py-1.5 text-xs font-mono-tabular cursor-pointer hover:border-[var(--dr-aqua)]/60 focus-visible:border-[var(--dr-aqua)] focus-visible:outline-none`}
      >
        <Calendar strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
        <span>{label ?? <bdi dir="ltr">{selYear !== curYear ? value : value.slice(5)}</bdi>}</span>
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/60 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="اختر تاريخ"
            dir="rtl"
            className={`w-full max-w-[352px] max-h-[90vh] overflow-y-auto rounded-2xl border ${t.panel} p-3 shadow-[0_12px_32px_rgba(0,0,0,0.9)]`}
          >
            <div className="mb-2 flex items-center gap-1.5">
              <button type="button" aria-label="الشهر السابق" onClick={() => shift(-1)} className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl ${t.nav} cursor-pointer`}>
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
              <button type="button" aria-label="الشهر التالي" onClick={() => shift(1)} className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl ${t.nav} cursor-pointer`}>
                <ChevronLeft strokeWidth={1.75} className="w-4 h-4" />
              </button>
            </div>
            <div className={`mb-1 grid grid-cols-7 gap-0.5 text-center text-xs ${t.head}`}>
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
                    onClick={() => {
                      onPick(iso);
                      setOpen(false);
                    }}
                    className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-sm font-mono-tabular cursor-pointer transition-colors ${
                      selected
                        ? 'glass-btn glass-btn--primary font-bold'
                        : isToday
                          ? 'border border-[var(--dr-aqua)]/60 text-[var(--dr-aqua)]'
                          : t.day
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
