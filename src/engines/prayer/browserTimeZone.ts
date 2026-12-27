/** The device's IANA zone; UTC only when Intl cannot say. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** `timeZone` when Intl accepts it, else the device zone (never a silent UTC+2). */
export function safeTimeZone(timeZone: string | undefined): string {
  if (timeZone) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone });
      return timeZone;
    } catch {
      // unknown zone name
    }
  }
  return browserTimeZone();
}
