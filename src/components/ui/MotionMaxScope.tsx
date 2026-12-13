import type { ReactNode } from 'react';

/** The root LazyMotion supplies drag and layout features for every subtree. */
export function MotionMaxScope({ children }: { children: ReactNode }) {
  return children;
}
