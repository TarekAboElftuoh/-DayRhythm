import { useEffect, useState } from 'react';
import { useIsMobileViewport } from '../lifeProfile/types';
import { COMPACT_ZOOM_PC, COMPACT_ZOOM_PHONE } from './timeGridLayout';

/** Viewport height and responsive compact zoom (0.5 on phone, 0.6 on PC). */
export function useGridScale() {
  const isMobile = useIsMobileViewport();
  const [vh, setVh] = useState<number>(() => (typeof window !== 'undefined' ? window.innerHeight : 800));

  useEffect(() => {
    const onResize = () => setVh(window.innerHeight);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return {
    vh,
    compactZoom: isMobile ? COMPACT_ZOOM_PHONE : COMPACT_ZOOM_PC,
    pillFloorPx: 44,
    pillMaxMin: 45,
  };
}
