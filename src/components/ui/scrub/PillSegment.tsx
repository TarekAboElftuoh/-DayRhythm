import React from 'react';
import { MotionMaxScope } from '../MotionMaxScope';
import { SegmentPill } from '../SegmentedTabs';

/** Segmented pill selector with a shared Framer `layoutId` thumb. */
export const PillSegment: React.FC<{ labels: string[]; index: number; layoutId: string }> = ({ labels, index, layoutId }) => (
  <MotionMaxScope>
    {labels.map((label, i) => (
      <div key={label} className="dr-press dr-press--chip relative flex h-full flex-1 items-center justify-center">
        {i === index && <SegmentPill layoutId={layoutId} />}
        <span data-segment-label={i === index ? '' : undefined} className={`relative whitespace-nowrap text-xs font-medium ${i === index ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)]'}`}>
          {label}
        </span>
      </div>
    ))}
  </MotionMaxScope>
);
