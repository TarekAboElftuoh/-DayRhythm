/** Bare item name for duplicate checks: no emoji/punctuation lead, no bidi marks, no "(clock)" tail. */
export function alertNameKey(text: string | undefined | null): string {
  return (text ?? '')
    .replace(/[⁦-⁩‎‏]/g, '')
    .replace(/^\s*التالي:\s*/, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** True when two alert strings name the same item (so only one should be drawn). */
export function sameAlertName(a: string | undefined | null, b: string | undefined | null): boolean {
  const ka = alertNameKey(a);
  return ka !== '' && ka === alertNameKey(b);
}
