import { forwardRef, useMemo } from 'react';
import { m, type HTMLMotionProps } from 'framer-motion';

/**
 * Shared press feel for primary buttons and chips: a quick spring on tap and a
 * light lift on hover. Reduced-motion users get no transform (MotionConfig in main.tsx).
 */
const HOVER_QUERY = '(hover: hover) and (pointer: fine)';
const canHover = (): boolean => typeof window !== 'undefined' && window.matchMedia(HOVER_QUERY).matches;

export const Pressable = forwardRef<HTMLButtonElement, HTMLMotionProps<'button'>>(function Pressable(props, ref) {
  // Touch devices never get hover lift (no sticky hover on Android).
  const hoverable = useMemo(canHover, []);
  return (
    <m.button
      ref={ref}
      whileTap={{ scale: 0.97 }}
      whileHover={hoverable ? { scale: 1.02 } : undefined}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      {...props}
    />
  );
});
