import { DEFAULT_TZ } from './defaultTimeZone';

/** The device's IANA zone; DEFAULT_TZ only when Intl cannot say. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TZ;
  } catch {
    return DEFAULT_TZ;
  }
}
