import type { ReactNode } from 'react';
import { LazyMotion, type FeatureBundle } from 'framer-motion';

let cachedDomMax: FeatureBundle | null = null;
const loadDomMax = (): Promise<FeatureBundle> =>
  import('framer-motion').then((mod) => {
    cachedDomMax = mod.domMax;
    return mod.domMax;
  });

/** Scoped domMax loader for drag and layout/layoutId subtrees under strict LazyMotion. */
export function MotionMaxScope({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={cachedDomMax ?? loadDomMax} strict>
      {children}
    </LazyMotion>
  );
}
