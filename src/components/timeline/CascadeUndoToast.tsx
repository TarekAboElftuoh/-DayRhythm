import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { Undo2 } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { SPRING_SNAPPY } from './types';

export interface CascadeUndoToastState {
  readonly movedCount: number;
  readonly overflowCount: number;
}

interface CascadeUndoToastProps {
  undoToast: CascadeUndoToastState | null;
  onUndo: () => void;
}

export const CascadeUndoToast: React.FC<CascadeUndoToastProps> = ({ undoToast, onUndo }) => (
  <AnimatePresence>
    {undoToast && (
      <m.div
        role="status"
        aria-live="polite"
        dir="rtl"
        initial={{ opacity: 0, y: 16, x: '-50%' }}
        animate={{ opacity: 1, y: 0, x: '-50%' }}
        exit={{ opacity: 0, y: 12, x: '-50%' }}
        transition={SPRING_SNAPPY}
        className="fixed bottom-[calc(11.25rem+env(safe-area-inset-bottom))] sm:bottom-24 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-full border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white px-4 py-1.5 text-xs text-[var(--text-primary)] [letter-spacing:0]"
      >
        <span className="truncate font-medium">
          تمت إزاحة <bdi dir="ltr" className="font-mono-tabular">{undoToast.movedCount}</bdi>
          {undoToast.overflowCount > 0 ? <> · فائض <bdi dir="ltr" className="font-mono-tabular">{undoToast.overflowCount}</bdi></> : null}
        </span>
        <button
          type="button"
          onClick={() => { haptic('click'); onUndo(); }}
          className="min-h-[44px] inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--dr-aqua)]/15 px-3 font-bold text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/25 cursor-pointer transition-colors"
        >
          <Undo2 strokeWidth={1.75} className="w-3.5 h-3.5" aria-hidden="true" />
          <span>تراجع</span>
        </button>
      </m.div>
    )}
  </AnimatePresence>
);
