const SHORT = new Intl.DateTimeFormat('ar-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const WITH_YEAR = new Intl.DateTimeFormat('ar-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** «1 يناير», plus the year only when it differs from `currentYear`. Input is YYYY-MM-DD. */
export function formatShortDateAr(iso: string, currentYear: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return (date.getUTCFullYear() === currentYear ? SHORT : WITH_YEAR).format(date);
}
