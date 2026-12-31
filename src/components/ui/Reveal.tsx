import type { ReactNode } from 'react';
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'framer-motion';

function RevealBody({ className, children }: { className: string; children: ReactNode }) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  return (
    <m.div
      inert={!present}
      className={`min-w-0 flow-root overflow-clip ${className}`.trim()}
      initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
      // Same curve as useHeightEase, so tall panels part evenly instead of jumping at the start.
      transition={{ duration: reduced ? 0 : 0.26, ease: [0.25, 0.1, 0.25, 1] }}
    >
      {children}
    </m.div>
  );
}

/**
 * Inline disclosure that eases its height open and closed and leaves no node behind when closed.
 * Inside a `space-y-*` parent, cancel the parent's gap in `className` (`-mt-2` when last, `mb-0` in
 * the middle) and put the same gap inside the children, so nothing shifts on mount.
 */
export function Reveal({ show, className = '', children }: { show: boolean; className?: string; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {show && <RevealBody key="reveal" className={className}>{children}</RevealBody>}
    </AnimatePresence>
  );
}
