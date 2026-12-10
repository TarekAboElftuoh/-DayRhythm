import { useCallback, useState } from 'react';
import { useMinWidth } from '../../hooks/useMinWidth';

const KEY = 'dr.scheduleSplit.v1';

const readSplit = (): boolean => {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
};

/** Desktop-only Split View preference; written only when the user toggles it. */
export function useScheduleSplit() {
  const canSplit = useMinWidth(1024);
  const [wanted, setWanted] = useState(readSplit);
  const toggleSplit = useCallback(() => {
    const next = !wanted;
    try {
      localStorage.setItem(KEY, String(next));
    } catch {
      // Blocked storage: the choice lasts for this session only.
    }
    setWanted(next);
  }, [wanted]);
  return { canSplit, isSplit: canSplit && wanted, toggleSplit };
}
