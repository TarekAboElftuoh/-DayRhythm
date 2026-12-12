import React, { useEffect, useRef } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { Undo2 } from 'lucide-react';
import type { DayTask } from '../../types/rhythm/dayTask';

const UNDO_MS = 4000;

/** Floating "undo delete"; expires on its own after 4s. */
export const UndoPill: React.FC<{ task: DayTask | null; onUndo: () => void; onExpire: () => void }> = ({ task, onUndo, onExpire }) => {
  const expire = useRef(onExpire);
  expire.current = onExpire;
  useEffect(() => {
    if (!task) return undefined;
    const timer = window.setTimeout(() => expire.current(), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [task]);

  return (
    <AnimatePresence>
      {task && (
        <m.button
          key="undo" type="button" onClick={onUndo}
          initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
          className="glass-elevated fixed bottom-[calc(11.25rem+env(safe-area-inset-bottom))] md:bottom-24 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] min-h-[44px] -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
        >
          <span className="truncate">تم حذف «{task.title.slice(0, 18)}»</span>
          <span className="flex shrink-0 items-center gap-1 text-[var(--dr-aqua)]"><Undo2 strokeWidth={1.75} className="h-4 w-4" />تراجع</span>
        </m.button>
      )}
    </AnimatePresence>
  );
};
