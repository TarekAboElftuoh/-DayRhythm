import { useCallback, useSyncExternalStore } from 'react';
import type { AppLanguage } from '../types/dayrhythm';

/** Reads the language the app already mirrors onto <html lang>; Arabic unless it says English. */
export const getUiLanguage = (): AppLanguage =>
  typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'ar';

/** Picks the string for the current language, outside React or in code that re-renders anyway. */
export function tr<T>(ar: T, en: T): T {
  return getUiLanguage() === 'en' ? en : ar;
}

function subscribe(onChange: () => void): () => void {
  if (typeof MutationObserver === 'undefined') return () => {};
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  return () => observer.disconnect();
}

export const useUiLanguage = (): AppLanguage =>
  useSyncExternalStore(subscribe, getUiLanguage, () => 'ar' as const);

/** `tr` that re-renders its component when the language changes, for memoised components. */
export function useTr() {
  const language = useUiLanguage();
  return useCallback(<T,>(ar: T, en: T): T => (language === 'en' ? en : ar), [language]);
}

/** Compact duration: «1 س 30 د» / "1h 30m". */
export function formatDurationUi(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  const hours = `${h}${tr(' س', 'h')}`;
  const mins = `${m}${tr(' د', 'm')}`;
  if (h === 0) return mins;
  return m === 0 ? hours : `${hours} ${mins}`;
}
