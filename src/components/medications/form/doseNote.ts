export const DOSE_UNITS = ['قرص', 'كبسولة', 'مل', 'قطرة', 'بخة'] as const;
type DoseUnit = (typeof DOSE_UNITS)[number];
const DOSE_AMOUNTS = [0.5, 1, 1.5, 2, 3] as const;
const UNIT_STEPS: Record<DoseUnit, readonly number[]> = {
  'قرص': DOSE_AMOUNTS,
  'كبسولة': [1, 2, 3, 4],
  'مل': [1, 2.5, 5, 10, 15],
  'قطرة': [1, 2, 3, 4],
  'بخة': [1, 2, 3, 4],
};
export const FOOD_INSTRUCTIONS = ['قبل الأكل', 'مع الأكل', 'بعد الأكل', 'على الريق'] as const;
/** Older medicines may carry it; the sleep preset replaced it. */
const SLEEP_INSTRUCTION = 'قبل النوم';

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
const isInstruction = (s: string): boolean => s === SLEEP_INSTRUCTION || (FOOD_INSTRUCTIONS as readonly string[]).includes(s);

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
