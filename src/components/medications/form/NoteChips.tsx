import React from 'react';

export const DOSE_NOTE_CHIPS = ['½ قرص', 'قرص', '2 قرص', 'مع الأكل', 'على الريق'] as const;

export interface NoteChipsProps {
  value: string;
  onChange: (next: string) => void;
  id?: string;
  className?: string;
}

/** Append a chip's text into doseNote (skips duplicates), plus free-text input. */
export function NoteChips({ value, onChange, id = 'dose-note', className = '' }: NoteChipsProps): React.ReactElement {
  const append = (chip: string): void => {
    const parts = value.split('·').map((p) => p.trim()).filter(Boolean);
    if (parts.includes(chip)) return;
    onChange([...parts, chip].join(' · '));
  };
  return (
    <div className={`flex flex-col gap-2 ${className}`.trim()}>
      <label htmlFor={id} className="text-xs text-zinc-400">ملاحظة الجرعة</label>
      <div dir="rtl" className="flex flex-wrap gap-2">
        {DOSE_NOTE_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => append(chip)}
            className="inline-flex min-h-[44px] items-center rounded-full border border-white/15 bg-[var(--bg-surface)] px-4 text-sm text-zinc-200 transition-colors duration-150"
          >
            {chip}
          </button>
        ))}
      </div>
      <input
        id={id}
        type="text"
        dir="auto"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="مثال: نصف قرص بعد الغداء"
        className="min-h-[44px] rounded-xl border border-white/15 bg-[var(--bg-surface)] px-3 text-sm"
      />
    </div>
  );
}
