import { useEffect, useState } from 'react';

/** Longest overlay exit is the vaul drawer (500ms). */
export const OVERLAY_EXIT_MS = 600;

/** True while open, and after closing long enough for the exit transition to finish. */
export function useExitLinger(open: boolean, ms = OVERLAY_EXIT_MS): boolean {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open || !mounted) return;
    const timer = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(timer);
  }, [open, mounted, ms]);
  return open || mounted;
}
