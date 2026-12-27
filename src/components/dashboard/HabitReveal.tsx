import type { ReactNode } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';

export function HabitReveal({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {children && (
        <m.div
          key="details"
          className="overflow-hidden"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.2, ease: 'easeInOut' }}
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>
  );
}
