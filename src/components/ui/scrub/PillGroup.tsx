import React from 'react';
import { ScrubTrack } from './ScrubTrack';
import { PillSegment } from './PillSegment';
import { haptic } from '../../../services/hapticBridge';

/** AMOLED segmented picker: tap/drag over pills, shared aqua thumb. Replaces button grids and native selects. */
export function PillGroup<T extends string | number>({ options, value, onChange, layoutId, label, className = '' }: {
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T; layoutId: string; label?: string; className?: string;
  onChange: (id: T) => void;
}): React.ReactElement {
  const len = options.length;
  const idx = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <ScrubTrack
      value={idx} min={0} max={Math.max(0, len - 1)} step={1} relative={false} rtl
      toValue={(f) => Math.min(len - 1, Math.floor(f * len))}
      onChange={(i) => { if (options[i] && options[i].id !== value) { onChange(options[i].id); haptic('tick'); } }}
      aria-label={label}
      className={`relative flex h-11 rounded-full ${className}`}
    >
      <div dir="rtl" className="flex h-full w-full items-center">
        <PillSegment labels={options.map((o) => o.label)} index={idx} layoutId={layoutId} />
      </div>
    </ScrubTrack>
  );
}
