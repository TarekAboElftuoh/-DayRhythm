import React, { useState } from 'react';
import { ChevronDown, Minus, Plus } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';

export const DOSE_UNITS = ['قرص', 'كبسولة', 'مل', 'قطرة', 'بخة'] as const;
export type DoseUnit = (typeof DOSE_UNITS)[number];
export const DOSE_AMOUNTS = [0.5, 1, 1.5, 2, 3] as const;
export const UNIT_STEPS: Record<DoseUnit, readonly number[]> = {
  'قرص': DOSE_AMOUNTS,
  'كبسولة': [1, 2, 3, 4],
  'مل': [1, 2.5, 5, 10, 15],
  'قطرة': [1, 2, 3, 4],
  'بخة': [1, 2, 3, 4],
};
export const DOSE_INSTRUCTIONS = ['قبل الأكل', 'مع الأكل', 'بعد الأكل', 'على الريق', 'قبل النوم'] as const;

export function stepsForUnit(unit: string): readonly number[] {
  return (UNIT_STEPS as Record<string, readonly number[]>)[unit] ?? DOSE_AMOUNTS;
}

export function snapAmountForUnit(amount: number | null, unit: string): number | null {
  if (amount === null) return null;
  const steps = stepsForUnit(unit);
  return steps.reduce((best, s) => (Math.abs(s - amount) < Math.abs(best - amount) ? s : best), steps[0]);
}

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

const STEP_BTN = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-[var(--text-primary)] hover:text-[var(--dr-aqua)] [html.theme-sun_&]:hover:text-[#0a6650] transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const PILL_BTN = 'inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center rounded-full border px-3 text-xs sm:text-sm transition-colors duration-150 cursor-pointer';
const IDLE = 'border-white/15 bg-[var(--bg-surface)] text-[var(--text-primary)] [html.theme-sun_&]:border-black/15';
const ON = 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] [html.theme-sun_&]:border-[#0a7a61]/50 [html.theme-sun_&]:bg-[#0a7a61]/10 [html.theme-sun_&]:text-[#0a6650]!';

/** Compact dose picker: unified amount+unit capsule, wrapped instruction pills, optional note. */
export function DoseInstructionPicker({ value, onChange, onSuggestAnchor, id = 'dose-note', className = '' }: DoseInstructionPickerProps): React.ReactElement {
  const p = parseDoseNote(value);
  const [noteOpen, setNoteOpen] = useState(p.note !== '');
  const steps = stepsForUnit(p.unit);
  const emit = (patch: Partial<ParsedDoseNote>): void => { haptic('tick'); onChange(formatDoseNote({ ...p, ...patch })); };

  const stepAmount = (dir: 1 | -1): void => {
    if (p.amount === null) { emit({ amount: steps.includes(1) ? 1 : steps[0] }); return; }
    const cur = p.amount;
    const next = dir > 0 ? steps.find((a) => a > cur) : [...steps].reverse().find((a) => a < cur);
    if (next !== undefined) emit({ amount: next });
  };
  const cycleUnit = (): void => {
    const nextUnit = DOSE_UNITS[(DOSE_UNITS.findIndex((u) => u === p.unit) + 1) % DOSE_UNITS.length];
    emit({ unit: nextUnit, amount: snapAmountForUnit(p.amount, nextUnit) });
  };
  const anchor = p.instruction === 'على الريق' ? 'wake' : p.instruction === 'قبل النوم' ? 'sleep' : null;
  const atMin = p.amount !== null && p.amount <= steps[0];
  const atMax = p.amount !== null && p.amount >= steps[steps.length - 1];

  return (
    <div dir="rtl" className={`flex flex-col gap-2 ${className}`.trim()}>
      <span className="text-xs text-[var(--text-muted)]">الجرعة</span>
      <div className="inline-flex self-start items-center rounded-2xl border border-white/15 bg-[var(--bg-surface)] [html.theme-sun_&]:border-black/15">
        <div dir="ltr" role="group" aria-label="الكمية" className="inline-flex items-center">
          <button type="button" aria-label="إنقاص" disabled={atMin} onClick={() => stepAmount(-1)} className={STEP_BTN}>
            <Minus aria-hidden="true" strokeWidth={1.75} className="h-4 w-4" />
          </button>
          {p.amount === null ? (
            <span className="min-w-[44px] px-1 text-center text-xs font-medium text-[var(--text-muted)]">بدون</span>
          ) : (
            <bdi dir="ltr" className="min-w-[44px] px-1 text-center font-mono-tabular text-base font-bold tabular-nums text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0a6650]">
              {formatAmount(p.amount)}
            </bdi>
          )}
          <button type="button" aria-label="زيادة" disabled={atMax} onClick={() => stepAmount(1)} className={STEP_BTN}>
            <Plus aria-hidden="true" strokeWidth={1.75} className="h-4 w-4" />
          </button>
        </div>
        <span aria-hidden="true" className="h-6 w-px bg-white/10 [html.theme-sun_&]:bg-black/10" />
        <button
          type="button"
          aria-label={`الوحدة: ${p.unit}`}
          onClick={cycleUnit}
          className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-sm font-medium text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0a6650] cursor-pointer transition-colors duration-150"
        >
          <span>{p.unit}</span>
          <ChevronDown aria-hidden="true" strokeWidth={2} className="h-3 w-3 opacity-70" />
        </button>
      </div>

      <div role="radiogroup" aria-label="تعليمات الجرعة" className="flex flex-wrap gap-2">
        {DOSE_INSTRUCTIONS.map((ins) => (
          <button
            key={ins}
            type="button"
            role="radio"
            aria-checked={p.instruction === ins}
            onClick={() => emit({ instruction: p.instruction === ins ? null : ins })}
            className={`${PILL_BTN} ${p.instruction === ins ? ON : IDLE}`}
          >
            {ins}
          </button>
        ))}
      </div>

      {anchor && onSuggestAnchor && (
        <button
          type="button"
          onClick={() => onSuggestAnchor(anchor)}
          className="self-start inline-flex min-h-[44px] items-center rounded-full border border-dashed border-[var(--dr-aqua)]/40 px-4 text-xs text-[var(--dr-aqua)] transition-colors duration-150 cursor-pointer [html.theme-sun_&]:border-[#0a7a61]/50 [html.theme-sun_&]:text-[#0a6650]"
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
          className="min-h-[44px] rounded-xl border border-white/15 bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] [html.theme-sun_&]:border-black/15"
        />
      ) : (
        <button type="button" onClick={() => setNoteOpen(true)} className="self-start inline-flex min-h-[44px] items-center px-2 text-xs text-[var(--text-muted)] transition-colors duration-150 cursor-pointer">
          + ملاحظة
        </button>
      )}
    </div>
  );
}
