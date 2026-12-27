// Single source of truth for after-Adhan prayer windows. Type-only imports: keep this file cycle-free.
import type { LifeProfile, PrayerDurations } from '../../types/rhythm/profile';
import type { PrayerTimeItem } from '../../types/dayrhythm';

export type PrayerDurationKey = keyof PrayerDurations;

export const PRAYER_DURATION_RANGES: Record<PrayerDurationKey, { def: number; min: number; max: number }> = {
  fajr: { def: 40, min: 30, max: 50 },
  dhuhr: { def: 20, min: 20, max: 30 },
  asr: { def: 20, min: 20, max: 30 },
  maghrib: { def: 20, min: 20, max: 30 },
  isha: { def: 20, min: 20, max: 30 },
  jumuah: { def: 50, min: 40, max: 60 },
};

export const PRAYER_DURATION_LABELS_AR: Record<PrayerDurationKey, string> = {
  fajr: 'الفجر',
  dhuhr: 'الظهر',
  asr: 'العصر',
  maghrib: 'المغرب',
  isha: 'العشاء',
  jumuah: 'الجمعة',
};

/** "الفجر 40 د (30–50) | …" for AI prompts. */
export function describePrayerDurationsAr(profile: PrayerWindowProfile | undefined): string {
  const durations = sanitizePrayerDurations(profile);
  return (Object.keys(PRAYER_DURATION_RANGES) as PrayerDurationKey[])
    .map((k) => `${PRAYER_DURATION_LABELS_AR[k]}[${k}] ${durations[k]} د (${PRAYER_DURATION_RANGES[k].min}–${PRAYER_DURATION_RANGES[k].max})`)
    .join(' | ');
}

export type PrayerWindowProfile = Partial<
  Pick<LifeProfile, 'prayerDurations' | 'prayerSilenceMinutes' | 'fajrSilenceMinutes'>
>;

function clampDuration(key: PrayerDurationKey, value: unknown, fallback: number): number {
  const { min, max } = PRAYER_DURATION_RANGES[key];
  const n = Number(value ?? NaN);
  return Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : fallback)));
}

/** Stored `prayerDurations` win per field; anything missing is migrated from the legacy two fields. */
export function sanitizePrayerDurations(profile: PrayerWindowProfile | undefined): PrayerDurations {
  const fajr = Number(profile?.fajrSilenceMinutes ?? PRAYER_DURATION_RANGES.fajr.def);
  const base = Number(profile?.prayerSilenceMinutes ?? PRAYER_DURATION_RANGES.dhuhr.def);
  const raw: Partial<PrayerDurations> = profile?.prayerDurations ?? {};
  const pick = (key: PrayerDurationKey, legacy: number) =>
    clampDuration(key, raw[key], clampDuration(key, legacy, PRAYER_DURATION_RANGES[key].def));
  return {
    fajr: pick('fajr', fajr),
    dhuhr: pick('dhuhr', base),
    asr: pick('asr', base),
    maghrib: pick('maghrib', base),
    isha: pick('isha', base),
    jumuah: pick('jumuah', Math.max(base, 50)),
  };
}

export const FRIDAY_WEEKDAY = 5;

/** Weekday (0=Sun) of a YYYY-MM-DD date; undefined when the string is not a date. */
export function weekdayOfIso(iso: string | undefined): number | undefined {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? undefined : d.getUTCDay();
}

type TimedPrayer = Pick<PrayerTimeItem, 'id' | 'adhanMinutes'>;

/** High-latitude summers: an Isha after midnight is tonight's, so it counts as 1440+ (after Maghrib). */
function tonightAdhanMin(prayer: TimedPrayer, day: ReadonlyArray<TimedPrayer>): number {
  const adhan = prayer.adhanMinutes;
  if (prayer.id !== 'isha' || adhan >= 720) return adhan;
  const maghrib = day.find((p) => p.id === 'maghrib');
  return maghrib && adhan < maghrib.adhanMinutes ? adhan + 1440 : adhan;
}

/**
 * True when this day's Isha alarm rings after midnight, i.e. on the next calendar date. False when the
 * adhan lead pulls it back before midnight: the day's own build already queues that minute tonight.
 */
export function ishaAlarmAfterMidnight(prayer: TimedPrayer & { alarmMinutes: number }, day: ReadonlyArray<TimedPrayer>): boolean {
  return tonightAdhanMin(prayer, day) >= 1440 && prayer.alarmMinutes <= prayer.adhanMinutes;
}

const DAY_ORDER: ReadonlyArray<PrayerTimeItem['id']> = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

/** False on extreme days (e.g. Tromsø) whose times are out of order: no prayer or sun link can be trusted. */
export function isPrayerDayUsableForLinks(prayers: ReadonlyArray<TimedPrayer>): boolean {
  const times = DAY_ORDER.flatMap((id) => {
    const p = prayers.find((x) => x.id === id);
    return p ? [tonightAdhanMin(p, prayers)] : [];
  });
  return times.every((t, i) => i === 0 || t > times[i - 1]);
}

export interface PrayerWindow {
  startMin: number; // the Adhan; 1440+ for a post-midnight Isha (tonight)
  endMin: number;
  durationMin: number;
}

/** After-Adhan window of one prayer, cut at the next Adhan so two windows never overlap. */
export function resolvePrayerWindow(
  prayer: Pick<PrayerTimeItem, 'id' | 'adhanMinutes'>,
  profile: PrayerWindowProfile | undefined,
  isFriday: boolean,
  nextAdhanMin?: number
): PrayerWindow {
  const durations = sanitizePrayerDurations(profile);
  const key: PrayerDurationKey =
    prayer.id === 'dhuhr' && isFriday ? 'jumuah' : prayer.id === 'sunrise' ? 'dhuhr' : prayer.id;
  const startMin = prayer.adhanMinutes;
  let endMin = startMin + durations[key];
  if (nextAdhanMin !== undefined && nextAdhanMin > startMin) endMin = Math.min(endMin, nextAdhanMin);
  return { startMin, endMin, durationMin: endMin - startMin };
}

/** Windows of all obligatory prayers, in input order, each capped at the following obligatory Adhan. */
export function resolvePrayerWindows<T extends Pick<PrayerTimeItem, 'id' | 'adhanMinutes' | 'isObligatory'>>(
  prayers: T[],
  profile: PrayerWindowProfile | undefined,
  weekday: number | undefined
): Array<PrayerWindow & { prayer: T }> {
  const obligatory = prayers.filter((p) => p.isObligatory);
  return obligatory.map((prayer) => {
    const adhan = tonightAdhanMin(prayer, obligatory);
    const later = obligatory.map((p) => tonightAdhanMin(p, obligatory)).filter((m) => m > adhan);
    const next = later.length > 0 ? Math.min(...later) : undefined;
    const timed = { id: prayer.id, adhanMinutes: adhan };
    return { prayer, ...resolvePrayerWindow(timed, profile, weekday === FRIDAY_WEEKDAY, next) };
  });
}
