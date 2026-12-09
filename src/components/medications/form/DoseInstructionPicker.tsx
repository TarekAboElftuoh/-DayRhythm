import React, { useState } from 'react';
import { Plus, Minus } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';

export const DOSE_AMOUNTS = [0.5, 1, 1.5, 2, 3] as const;
export const DOSE_UNITS = ['قرص', 'كبسولة', 'مل', 'قطرة', 'بخة'] as const;
export const DOSE_INSTRUCTIONS = ['قبل الأكل', 'مع الأكل', 'بعد الأكل', 'على الريق', 'قبل النوم'] as const;

export interface ParsedDoseNote {
  amount: number | null;
  unit: string;
  instruction: string | null;
  note: string;
}

const SEP = ' · ';
const AMOUNT_RE = /^(½|\d+(?:\.\d+)?)\s+(\S+)$/;

const isUnit = (s: string): boolean => (DOSE_UNITS as readonly string[]).includes(s);
const isInstruction = (s: string): boolean => (DOSE_INSTRUCTIONS as readonly string[]).includes(s);

/** `amount unit · instruction · note` -> parts. Unknown leading text falls into `note`. */
export function parseDoseNote(raw: string): ParsedDoseNote {
  const parts = raw.split('·').map((p) => p.trim()).filter(Boolean);
  const out: ParsedDoseNote = { amount: null, unit: DOSE_UNITS[0], instruction: null, note: '' };
  const m = parts.length > 0 ? AMOUNT_RE.exec(parts[0]) : null;
  if (m && isUnit(m[2])) {
    out.amount = m[1] === '½' ? 0.5 : Number(m[1]);
    out.unit = m[2];
    parts.shift();
  } else if (parts.length > 0 && isUnit(parts[0])) {
    out.amount = 1;
    out.unit = parts[0];
    parts.shift();
  }
  if (parts.length > 0 && isInstruction(parts[0])) {
    out.instruction = parts[0];
    parts.shift();
  }
  out.note = parts.join(SEP);
  return out;
}

export const formatAmount = (n: number): string => (n === 0.5 ? '½' : String(n));

export function formatDoseNote(p: ParsedDoseNote): string {
  const head = p.amount === null ? '' : `${formatAmount(p.amount)} ${p.unit}`;
  return [head, p.instruction ?? '', p.note.trim()].filter(Boolean).join(SEP);
}

export interface DoseInstructionPickerProps {
  value: string;
  onChange: (next: string) => void;
  onSuggestAnchor?: (ref: 'wake' | 'sleep') => void;
  id?: string;
  className?: string;
}

const BTN = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border text-sm transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const IDLE = 'border-white/15 bg-[var(--bg-surface)] text-zinc-200 [html.theme-sun_&]:border-black/15 [html.theme-sun_&]:bg-white [html.theme-sun_&]:text-zinc-800';
const ON = 'border-[#7FFFD4]/50 bg-[#7FFFD4]/15 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/50 [html.theme-sun_&]:bg-[#0a7a61]/10 [html.theme-sun_&]:text-[#0a6650]';

/** Compact dose picker: amount stepper + unit chip, instruction rail, optional note. Stores `doseNote` string. */
export function DoseInstructionPicker({ value, onChange, onSuggestAnchor, id = 'dose-note', className = '' }: DoseInstructionPickerProps): React.ReactElement {
  const p = parseDoseNote(value);
  const [noteOpen, setNoteOpen] = useState(p.note !== '');
  const emit = (patch: Partial<ParsedDoseNote>): void => { haptic('tick'); onChange(formatDoseNote({ ...p, ...patch })); };

  const stepAmount = (dir: 1 | -1): void => {
    if (p.amount === null) { emit({ amount: 1 }); return; }
    const cur = p.amount;
    const next = dir > 0 ? DOSE_AMOUNTS.find((a) => a > cur) : [...DOSE_AMOUNTS].reverse().find((a) => a < cur);
    if (next !== undefined) emit({ amount: next });
  };
  const cycleUnit = (): void => emit({ unit: DOSE_UNITS[(DOSE_UNITS.findIndex((u) => u === p.unit) + 1) % DOSE_UNITS.length] });
  const anchor = p.instruction === 'على الريق' ? 'wake' : p.instruction === 'قبل النوم' ? 'sleep' : null;
  const atMin = p.amount !== null && p.amount <= DOSE_AMOUNTS[0];
  const atMax = p.amount !== null && p.amount >= DOSE_AMOUNTS[DOSE_AMOUNTS.length - 1];

  return (
    <div dir="rtl" className={`flex flex-col gap-2 ${className}`.trim()}>
      <span className="text-xs text-zinc-400 [html.theme-sun_&]:text-zinc-600">الجرعة</span>
      <div className="flex items-center gap-2">
        <div dir="ltr" role="group" aria-label="الكمية" className="flex items-center gap-1">
          <button type="button" aria-label="إنقاص" disabled={atMin} onClick={() => stepAmount(-1)} className={`${BTN} ${IDLE}`}>
            <Minus aria-hidden="true" strokeWidth={1.75} className="h-4 w-4" />
          </button>
          <bdi dir="ltr" className="min-w-[44px] text-center font-mono-tabular text-base font-bold text-[#7FFFD4] [html.theme-sun_&]:text-[#0a6650]">
            {p.amount === null ? '–' : formatAmount(p.amount)}
          </bdi>
          <button type="button" aria-label="زيادة" disabled={atMax} onClick={() => stepAmount(1)} className={`${BTN} ${IDLE}`}>
            <Plus aria-hidden="true" strokeWidth={1.75} className="h-4 w-4" />
          </button>
        </div>
        <button type="button" aria-label={`الوحدة: ${p.unit}`} onClick={cycleUnit} className={`${BTN} px-4 ${ON}`}>{p.unit}</button>
      </div>

      <div role="radiogroup" aria-label="تعليمات الجرعة" className="flex gap-2 overflow-x-auto pb-1">
        {DOSE_INSTRUCTIONS.map((ins) => (
          <button
            key={ins}
            type="button"
            role="radio"
            aria-checked={p.instruction === ins}
            onClick={() => emit({ instruction: p.instruction === ins ? null : ins })}
            className={`${BTN} shrink-0 whitespace-nowrap px-4 ${p.instruction === ins ? ON : IDLE}`}
          >
            {ins}
          </button>
        ))}
      </div>

      {anchor && onSuggestAnchor && (
        <button
          type="button"
          onClick={() => onSuggestAnchor(anchor)}
          className="self-start inline-flex min-h-[44px] items-center rounded-full border border-dashed border-[#7FFFD4]/40 px-4 text-xs text-[#7FFFD4] transition-colors duration-150 cursor-pointer [html.theme-sun_&]:border-[#0a7a61]/50 [html.theme-sun_&]:text-[#0a6650]"
        >
          {anchor === 'wake' ? 'ربط بالاستيقاظ' : 'ربط بالنوم'}
        </button>
      )}

      {noteOpen ? (
        <input
          id={id}
          type="text"
          dir="auto"
          autoFocus={p.note === ''}
          value={p.note}
          onChange={(e) => onChange(formatDoseNote({ ...p, note: e.target.value }))}
          placeholder="ملاحظة"
          aria-label="ملاحظة الجرعة"
          className="min-h-[44px] rounded-xl border border-white/15 bg-[var(--bg-surface)] px-3 text-sm text-zinc-100 [html.theme-sun_&]:border-black/15 [html.theme-sun_&]:bg-white [html.theme-sun_&]:text-zinc-900"
        />
      ) : (
        <button type="button" onClick={() => setNoteOpen(true)} className="self-start inline-flex min-h-[44px] items-center px-2 text-xs text-zinc-400 transition-colors duration-150 cursor-pointer [html.theme-sun_&]:text-zinc-600">
          + ملاحظة
        </button>
      )}
    </div>
  );
}
