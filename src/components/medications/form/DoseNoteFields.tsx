import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { CHOICE, CHOICE_OFF, CHOICE_ON } from '../../ui/choiceStyles';
import { GlassInput } from '../../ui/GlassInput';
import { SEGMENT_TRACK, SegmentButton } from '../../ui/SegmentButton';
import {
  DOSE_UNITS, FOOD_INSTRUCTIONS, formatAmount, formatDoseNote, parseDoseNote, snapAmountForUnit, stepsForUnit, type ParsedDoseNote,
} from './doseNote';

interface DoseNoteFieldProps {
  /** The whole dose note: amount, food and free text live in one string. */
  value: string;
  onChange: (next: string) => void;
}

const patchNote = (value: string, patch: Partial<ParsedDoseNote>) => formatDoseNote({ ...parseDoseNote(value), ...patch });
const STEP_BTN = 'dr-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-ink cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

export function DoseAmountField({ value, onChange }: DoseNoteFieldProps) {
  const { amount, unit } = parseDoseNote(value);
  const steps = stepsForUnit(unit);
  const first = steps.includes(1) ? 1 : steps[0];
  const set = (patch: Partial<ParsedDoseNote>) => { haptic('tick'); onChange(patchNote(value, patch)); };
  const stepAmount = (dir: 1 | -1) => {
    if (amount === null) { set({ amount: first }); return; }
    const next = dir > 0 ? steps.find((a) => a > amount) : [...steps].reverse().find((a) => a < amount);
    set({ amount: next ?? (dir < 0 ? null : amount) });
  };
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-3">
        <div dir="ltr" role="group" aria-label="الكمية" className="glass-btn inline-flex items-center rounded-xl">
          <button type="button" aria-label="إنقاص الكمية" disabled={amount === null} onClick={() => stepAmount(-1)} className={STEP_BTN}>
            <Minus aria-hidden="true" strokeWidth={1.75} className="size-4" />
          </button>
          {amount === null
            ? <span className="min-w-[56px] text-center text-[15px] font-bold text-ink">بدون</span>
            : <bdi dir="ltr" className="min-w-[56px] text-center text-[15px] font-bold tabular-nums text-[var(--dr-ink-on-wash)]">{formatAmount(amount)}</bdi>}
          <button type="button" aria-label="زيادة الكمية" disabled={amount !== null && amount >= steps[steps.length - 1]} onClick={() => stepAmount(1)} className={STEP_BTN}>
            <Plus aria-hidden="true" strokeWidth={1.75} className="size-4" />
          </button>
        </div>
        {amount !== null && <span className="text-[15px] font-bold text-ink">{unit}</span>}
      </div>
      <div role="group" aria-label="وحدة الجرعة" className={SEGMENT_TRACK}>
        {DOSE_UNITS.map((option) => {
          const active = amount !== null && unit === option;
          return (
            <SegmentButton key={option} active={active} layoutId="med-dose-unit" aria-pressed={active}
              onClick={() => set({ unit: option, amount: snapAmountForUnit(amount ?? 1, option) })}>
              {option}
            </SegmentButton>
          );
        })}
      </div>
    </div>
  );
}

/** Shown with the reminder; it never moves a dose. */
export function FoodField({ value, onChange }: DoseNoteFieldProps) {
  const { instruction } = parseDoseNote(value);
  const legacy = instruction && !(FOOD_INSTRUCTIONS as readonly string[]).includes(instruction) ? [instruction] : [];
  return (
    <div role="group" aria-label="مع الأكل" className="grid grid-cols-4 gap-2">
      {[...FOOD_INSTRUCTIONS, ...legacy].map((option) => {
        const active = instruction === option;
        return (
          <button key={option} type="button" aria-pressed={active}
            onClick={() => { haptic('tick'); onChange(patchNote(value, { instruction: active ? null : option })); }}
            className={`${CHOICE} focus-visible:-outline-offset-2 whitespace-nowrap px-0.5 ${active ? CHOICE_ON : CHOICE_OFF}`}>
            {option}
          </button>
        );
      })}
    </div>
  );
}

export function FreeNoteField({ value, onChange }: DoseNoteFieldProps) {
  // Kept as typed: the stored note is trimmed, which would eat each space on the way in.
  const [text, setText] = useState(() => parseDoseNote(value).note);
  return (
    <GlassInput dir={text ? 'auto' : 'rtl'} aria-label="ملاحظة الجرعة" placeholder="مثال: كوب ماء كامل" value={text}
      onValueChange={(next) => { setText(next); onChange(patchNote(value, { note: next })); }} />
  );
}
