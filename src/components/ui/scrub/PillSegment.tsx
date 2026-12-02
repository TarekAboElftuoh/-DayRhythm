import React from 'react';
import { motion } from 'framer-motion';
import { SCRUB_SPRING } from './tokens';

/** Segmented pill selector with a shared Framer `layoutId` thumb. */
export const PillSegment: React.FC<{ labels: string[]; index: number; layoutId: string }> = ({ labels, index, layoutId }) => (
  <>
    {labels.map((label, i) => (
      <div key={label} className="relative flex h-full flex-1 items-center justify-center">
        {i === index && (
          <motion.span
            layoutId={layoutId}
            transition={SCRUB_SPRING}
            className="absolute inset-0.5 rounded-full border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15"
          />
        )}
        <span className={`relative z-10 whitespace-nowrap text-[11px] font-medium ${i === index ? 'text-[var(--dr-aqua)]' : 'text-zinc-500'}`}>
          {label}
        </span>
      </div>
    ))}
  </>
);
