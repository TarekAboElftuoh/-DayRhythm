/**
 * Reports whether the Windows desktop capsule is switched on. The shell sends it in
 * `dayrhythm:win-prefs` on request and whenever it is hidden or shown natively.
 */
export function subscribeCapsuleVisibility(onChange: (visible: boolean) => void): () => void {
  const onWinPrefs = (ev: Event) => {
    const visible = (ev as CustomEvent<{ capsuleVisible?: boolean }>).detail?.capsuleVisible;
    if (typeof visible === 'boolean') onChange(visible);
  };
  window.addEventListener('dayrhythm:win-prefs', onWinPrefs);
  return () => window.removeEventListener('dayrhythm:win-prefs', onWinPrefs);
}
