import React from 'react';
import { m } from 'framer-motion';
import { MotionMaxScope } from '../MotionMaxScope';
import { SCRUB_SPRING } from './tokens';

/** Segmented pill selector with a shared Framer `layoutId` thumb. */
export const PillSegment: React.FC<{ labels: string[]; index: number; layoutId: string }> = ({ labels, index, layoutId }) => (
  <MotionMaxScope>
    {labels.map((label, i) => (
      <div key={label} className="relative flex h-full flex-1 items-center justify-center">
        {i === index && (
          <m.span
            layoutId={layoutId}
            transition={SCRUB_SPRING}
            className="absolute inset-0.5 rounded-full border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15"
          />
        )}
        <span className={`relative z-10 whitespace-nowrap text-[11px] font-medium ${i === index ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)]'}`}>
          {label}
        </span>
      </div>
    ))}
  </MotionMaxScope>
);
