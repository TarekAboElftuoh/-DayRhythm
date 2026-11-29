import { forwardRef } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';

/**
 * Shared press feel for primary buttons and chips: a quick spring on tap and a
 * light lift on hover. Reduced-motion users get no transform (MotionConfig in main.tsx).
 */
export const Pressable = forwardRef<HTMLButtonElement, HTMLMotionProps<'button'>>(function Pressable(props, ref) {
  return (
    <motion.button
      ref={ref}
      whileTap={{ scale: 0.97 }}
      whileHover={{ scale: 1.02 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      {...props}
    />
  );
});
