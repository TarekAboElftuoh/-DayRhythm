import React from 'react';
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'framer-motion';

const LEAVING = 'pointer-events-none absolute inset-x-0 top-0 z-10 overflow-clip';

function FadePanel({ children, className = '' }: React.PropsWithChildren<{ className?: string }>) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  return (
    <m.div
      inert={!present}
      aria-hidden={!present}
      className={present ? `min-w-0 ${className}`.trim() : LEAVING}
      initial={false}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced || present ? 0 : 0.16, ease: 'easeOut' }}
    >
      {children}
    </m.div>
  );
}

/**
 * 120Hz compositor-only tab switcher matching AppMainTabs:
 * the incoming panel is opaque immediately so brightness never dips,
 * while the leaving panel fades out smoothly above it without layout shift.
 */
export const TabFadePanel: React.FC<{
  activeKey: string;
  className?: string;
  children: React.ReactNode;
}> = ({ activeKey, className = '', children }) => (
  <div className="relative min-w-0">
    <AnimatePresence mode="sync" initial={false}>
      <FadePanel key={activeKey} className={className}>
        {children}
      </FadePanel>
    </AnimatePresence>
  </div>
);
