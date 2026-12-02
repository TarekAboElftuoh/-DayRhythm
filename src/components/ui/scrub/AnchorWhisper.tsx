import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';

/** Non-blocking amber anchor hint line; tap to nudge when `onNudge` given. */
export const AnchorWhisper: React.FC<{ text: string; show: boolean; onNudge?: () => void; nudgeLabel?: string }> = ({ text, show, onNudge, nudgeLabel = ' · انقل بعدها ←' }) => (
  <AnimatePresence initial={false}>
    {show && (
      <motion.button
        key="anchor-whisper"
        type="button"
        dir="rtl"
        initial={{ opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: 'auto' }}
        exit={{ opacity: 0, height: 0 }}
        transition={{ duration: 0.15 }}
        disabled={!onNudge}
        onClick={() => onNudge?.()}
        className="mt-1 block w-full cursor-pointer text-start text-[10px] text-amber-400/80 disabled:cursor-default"
      >
        {text}{onNudge ? nudgeLabel : ''}
      </motion.button>
    )}
  </AnimatePresence>
);
