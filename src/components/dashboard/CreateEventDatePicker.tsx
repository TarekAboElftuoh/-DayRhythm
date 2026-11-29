import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

const WEEKDAYS = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];
const pad = (n: number) => String(n).padStart(2, '0');
const monthTitleFmt = new Intl.DateTimeFormat('ar', { month: 'long', year: 'numeric', timeZone: 'UTC' });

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
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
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
  const title = monthTitleFmt.format(new Date(Date.UTC(view.y, view.m - 1, 1)));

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
        <Calendar strokeWidth={1.75} className="w-3 h-3 text-[var(--dr-aqua)]" />
        <span>{value.slice(5)}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="اختر تاريخ"
          className="absolute start-0 top-full z-30 mt-2 w-[248px] rounded-xl border border-[var(--dr-aqua)]/45 bg-black p-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.9)]"
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="الشهر السابق" onClick={() => shift(-1)} className="p-1 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer">
              <ChevronRight strokeWidth={1.75} className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold text-white">{title}</span>
            <button type="button" aria-label="الشهر التالي" onClick={() => shift(1)} className="p-1 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer">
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
                  className={`h-7 rounded-xl text-xs font-mono-tabular cursor-pointer transition-colors ${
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
      )}
    </div>
  );
};
