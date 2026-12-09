import React from 'react';
import { PillGroup } from '../../ui/scrub/PillGroup';
import type { MedicationFastingPolicy } from '../../../types/rhythm/integrations';

const OPTIONS: ReadonlyArray<{ id: MedicationFastingPolicy; label: string }> = [
  { id: 'auto-nearest', label: 'الأقرب تلقائياً' },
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
  /** Short reason label, e.g. السحور. */
  reason?: string;
}

export interface FastingPolicyPickerProps {
  value: MedicationFastingPolicy;
  onChange: (next: MedicationFastingPolicy) => void;
  /** Unique per form instance (add vs edit) to avoid shared-layout collision. */
  layoutId: string;
  /** Moved-time preview; shown whenever provided (fasting days). */
  preview?: FastingPreview | null;
  className?: string;
}

/** Fasting policy picker with live moved-time preview. */
export function FastingPolicyPicker({ value, onChange, layoutId, preview, className = '' }: FastingPolicyPickerProps): React.ReactElement {
  return (
    <div className={`flex flex-col gap-2 ${className}`.trim()}>
      <span className="text-xs text-zinc-400 [html.theme-sun_&]:text-zinc-600">سياسة الصيام</span>
      <PillGroup options={OPTIONS} value={value} onChange={onChange} layoutId={layoutId} label="سياسة الصيام" />
      {preview && (
        <p className="text-xs text-zinc-300 [html.theme-sun_&]:text-zinc-800" aria-live="polite">
          {preview.to
            ? <><bdi dir="ltr">{preview.from}</bdi> ← <bdi dir="ltr">{preview.to}</bdi>{preview.reason ? ` (${preview.reason})` : ''}</>
            : <><bdi dir="ltr">{preview.from}</bdi> · متخطى اليوم</>}
        </p>
      )}
    </div>
  );
}
