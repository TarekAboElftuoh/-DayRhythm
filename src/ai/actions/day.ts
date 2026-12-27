const locked = new Set(['adhanMinutes', 'prayerDurations', 'prayerSilenceMinutes', 'fajrSilenceMinutes', 'oneTimeSilenceMinutes']);
export function hasPrayerMutation(value: unknown): boolean {
  return value !== null && typeof value === 'object' &&
    Object.entries(value).some(([key, child]) => locked.has(key) || hasPrayerMutation(child));
}
