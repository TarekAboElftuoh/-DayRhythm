export interface ArForms {
  /** 1 */ one: string;
  /** 2 */ two: string;
  /** 3–10 */ few: string;
  /** 11+ */ many: string;
}

export const AR_DAY: ArForms = { one: 'يوم', two: 'يومان', few: 'أيام', many: 'يومًا' };
/** After a verb or «نحو», where the dual is «يومين». */
export const AR_DAY_AFTER: ArForms = { ...AR_DAY, one: 'يومًا', two: 'يومين' };
export const AR_DOSE: ArForms = { one: 'جرعة', two: 'جرعتان', few: 'جرعات', many: 'جرعة' };

/** Arabic counted noun: 1 and 2 use the bare singular/dual, 0 and others lead with the western numeral. */
export function arCount(n: number, forms: ArForms): string {
  const v = Math.abs(Math.trunc(n));
  if (v === 1) return forms.one;
  if (v === 2) return forms.two;
  const mod = v % 100;
  return `${v} ${v === 0 || (mod >= 3 && mod <= 10) ? forms.few : forms.many}`;
}
