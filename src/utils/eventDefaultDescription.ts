const ARABIC_RE = /[\u0600-\u06FF]/;
const LATIN_RE = /[A-Za-z]/;

type TitleScript = 'mixed' | 'latin' | 'arabic';

function detectTitleScript(title: string): TitleScript {
  const hasArabic = ARABIC_RE.test(title);
  const hasLatin = LATIN_RE.test(title);
  if (hasArabic && hasLatin) return 'mixed';
  if (hasLatin && !hasArabic) return 'latin';
  return 'arabic';
}

export function getDefaultCreatedDescription(title: string): string {
  const script = detectTitleScript(title);
  if (script === 'mixed') return 'تم الإنشاء عبر لوحة إيقاع اليوم | DayRhythm';
  if (script === 'latin') return 'Created using the DayRhythm dashboard';
  return 'تم الإنشاء عبر إيقاع اليوم';
}

export function resolveCreatedEventDescription(title: string, userDescription?: string): string {
  const trimmed = userDescription?.trim();
  if (trimmed) return trimmed;
  return getDefaultCreatedDescription(title);
}

/** Display-only fallback for Google Calendar events with an empty description. */
export function getCalendarFallbackDescription(title: string): string {
  const script = detectTitleScript(title);
  if (script === 'mixed') return 'مُزامن من تقويم جوجل | Google Calendar';
  if (script === 'latin') return 'Synced from Google Calendar';
  return 'مُزامن من تقويم جوجل';
}

/** Display-only resolver: never persist this fallback back to Google Calendar. */
export function resolveDisplayEventDescription(title: string, description?: string): string {
  const trimmed = description?.trim();
  if (trimmed) return trimmed;
  return getCalendarFallbackDescription(title);
}
