import React from 'react';
import { PillGroup } from '../../ui/scrub/PillGroup';
import type { MedicationFastingPolicy } from '../../../types/rhythm/integrations';

const OPTIONS: ReadonlyArray<{ id: MedicationFastingPolicy; label: string }> = [
  { id: 'auto-nearest', label: 'الأقرب' },
  { id: 'before-fajr', label: 'قبل الفجر' },
  { id: 'after-maghrib', label: 'بعد المغرب' },
  { id: 'skip', label: 'تخطي' },
  { id: 'unchanged', label: 'كما هو' },
];

export interface FastingPreview {
  /** Pre-formatted 12h original time. */
  from: string;
  /** Pre-formatted 12h effective time; null when skipped. */
  to: string | null;
}

export interface FastingPolicyPickerProps {
  value: MedicationFastingPolicy;
  onChange: (next: MedicationFastingPolicy) => void;
  /** Unique per form instance (add vs edit) to avoid shared-layout collision. */
  layoutId: string;
  /** Set only when fasting applies and a dose falls in the fasting window. */
  preview?: FastingPreview | null;
  className?: string;
}

/** Fasting policy picker with live moved-time preview. */
export function FastingPolicyPicker({ value, onChange, layoutId, preview, className = '' }: FastingPolicyPickerProps): React.ReactElement {
  return (
    <div className={`flex flex-col gap-2 ${className}`.trim()}>
      <span className="text-xs text-zinc-400">سياسة الصيام</span>
      <PillGroup options={OPTIONS} value={value} onChange={onChange} layoutId={layoutId} label="سياسة الصيام" />
      {preview && value !== 'unchanged' && (
        <p className="text-xs text-zinc-300" aria-live="polite">
          {preview.to
            ? <><bdi dir="ltr">{preview.from}</bdi> ← <bdi dir="ltr">{preview.to}</bdi></>
            : <><bdi dir="ltr">{preview.from}</bdi> · متخطى اليوم</>}
        </p>
      )}
    </div>
  );
}
