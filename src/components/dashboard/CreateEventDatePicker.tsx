import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

const WEEKDAYS = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];
const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('ar-u-nu-latn', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, i, 1))));

/** Lightweight popover calendar: no native date input, no focus trap. Values are YYYY-MM-DD. */
export const CreateEventDatePicker: React.FC<{
  value: string;
  todayIso: string;
  onPick: (iso: string) => void;
}> = ({ value, todayIso, onPick }) => {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) });
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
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
  const years = Array.from({ length: 11 }, (_, i) => curYear - 1 + i);
  if (!years.includes(view.y)) years.push(view.y);
  years.sort((a, b) => a - b);
  const selYear = Number(value.slice(0, 4));
  const selectCls = 'min-h-[40px] flex-1 rounded-xl border border-white/12 bg-black px-2 text-sm font-bold text-white cursor-pointer focus-visible:border-[var(--dr-aqua)] focus-visible:outline-none';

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
        className="flex h-full w-full items-center justify-center gap-1 rounded-xl border border-white/12 bg-black/65 py-1.5 text-xs font-mono-tabular text-zinc-200 cursor-pointer hover:border-[var(--dr-aqua)]/60 focus-visible:border-[var(--dr-aqua)] focus-visible:outline-none"
      >
        <Calendar strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
        <span>{selYear !== curYear ? value : value.slice(5)}</span>
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/60 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="اختر تاريخ"
            dir="rtl"
            className="w-full max-w-[340px] max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--dr-aqua)]/45 bg-black p-3 shadow-[0_12px_32px_rgba(0,0,0,0.9)]"
          >
            <div className="mb-2 flex items-center gap-1.5">
              <button type="button" aria-label="الشهر السابق" onClick={() => shift(-1)} className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer">
                <ChevronRight strokeWidth={1.75} className="w-4 h-4" />
              </button>
              <select aria-label="الشهر" value={view.m} onChange={(e) => setView((v) => ({ ...v, m: Number(e.target.value) }))} className={selectCls}>
                {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
              </select>
              <select aria-label="السنة" value={view.y} onChange={(e) => setView((v) => ({ ...v, y: Number(e.target.value) }))} className={`${selectCls} font-mono-tabular`}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <button type="button" aria-label="الشهر التالي" onClick={() => shift(1)} className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer">
                <ChevronLeft strokeWidth={1.75} className="w-4 h-4" />
              </button>
            </div>
            <div className="mb-1 grid grid-cols-7 gap-0.5 text-center text-xs text-zinc-500">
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
                    className={`min-h-[36px] rounded-xl text-sm font-mono-tabular cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[var(--dr-aqua)] font-bold text-black'
                        : isToday
                          ? 'border border-[var(--dr-aqua)]/60 text-[var(--dr-aqua)]'
                          : 'text-zinc-300 hover:bg-white/10'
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
