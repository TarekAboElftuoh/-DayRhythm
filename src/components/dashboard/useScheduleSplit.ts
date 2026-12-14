import { useCallback, useEffect, useState } from 'react';
import { useMinWidth } from '../../hooks/useMinWidth';

const KEY = 'dr.scheduleSplit.v1';
// Dashboard switches to twelve columns at lg. Leave a usable timeline beside the task rail.
const SPLIT_MIN_WIDTH = 1024;
/** Just past the panel's 240ms slide, for when `transitionend` never fires (reduced motion). */
const CLOSE_FALLBACK_MS = 260;

export type SplitPanel = 'open' | 'closing' | 'closed';

const readSplit = (): boolean => {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
};

/** Desktop-only Split View preference; written only when the user toggles it. */
export function useScheduleSplit() {
  const canSplit = useMinWidth(SPLIT_MIN_WIDTH);
  const [panel, setPanel] = useState<SplitPanel>(() => (readSplit() ? 'open' : 'closed'));
  const finishClose = useCallback(() => setPanel((p) => (p === 'closing' ? 'closed' : p)), []);
  useEffect(() => {
    if (panel !== 'closing') return undefined;
    const timer = window.setTimeout(finishClose, CLOSE_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [panel, finishClose]);
  const toggleSplit = useCallback(() => {
    const next = panel !== 'open';
    try {
      localStorage.setItem(KEY, String(next));
    } catch {
      // Blocked storage: the choice lasts for this session only.
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setPanel(next ? 'open' : reduced ? 'closed' : 'closing');
  }, [panel]);
  // Keep the wide layout mounted through exit. The header follows the live panel state.
  const isSplit = canSplit && panel !== 'closed';
  return { canSplit, isSplit, panel, toggleSplit, finishClose };
}
