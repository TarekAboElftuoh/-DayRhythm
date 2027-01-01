import type { DynamicHabit, DynamicHabitAnchor, DynamicHabitStatus, HabitCadence, HabitMagnet, HabitMagnetPeriod } from '../types/dayrhythm';
import { clampInt } from './fieldSanitizers';
import { habitLeadDays } from '../engines/rhythm/habitLeadDays';
import { anchorSides, clampHabitDuration, clampMagnetGap, sanitizeSuhoorPolicy } from '../engines/rhythm/habitLimits';
import { migrateSunHabit } from '../engines/rhythm/migrateSunHabits';
import { prayerOffsetMagnet } from '../engines/rhythm/habitPrayerOffset';
import { DATE_KEY_RE, sanitizeIdToken } from './sanitizeShared';
import { cleanHabitStamps } from '../utils/habitMerge';
import { habitResilienceFields } from '../utils/waveOneSyncFields';

const VALID_HABIT_ANCHORS: ReadonlyArray<DynamicHabitAnchor> = [
  'after-wake',
  'before-sleep',
  'after-fajr',
  'sunrise-light',
  'duha',
  'after-dhuhr',
  'after-asr',
  'pre-maghrib',
  'after-maghrib',
  'after-isha',
  'sun-morning',
  'sun-noon',
  'sun-evening',
  'sun-morning-end',
  'sun-noon-end',
  'sun-evening-end',
  'any-free-slot',
];

const VALID_MAGNET_PERIODS: ReadonlyArray<HabitMagnetPeriod> = [
  'fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'sun-morning', 'sun-noon', 'sun-evening', 'wake', 'sleep',
];

function sanitizeHabitMagnet(raw: unknown): HabitMagnet | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { period, edge, offsetMin, untilPeriod, untilOffsetMin } = raw as Partial<HabitMagnet>;
  if (!period || !VALID_MAGNET_PERIODS.includes(period) || (edge !== 'before' && edge !== 'after')) return undefined;
  if (!anchorSides(period).includes(edge)) return undefined;
  const offset = typeof offsetMin === 'number' ? clampMagnetGap(offsetMin) : 0;
  // Range mode: only after A, up to the "before" side of a different, valid anchor.
  const rangeOk = edge === 'after' && untilPeriod && untilPeriod !== period
    && VALID_MAGNET_PERIODS.includes(untilPeriod) && anchorSides(untilPeriod).includes('before');
  const untilOffset = typeof untilOffsetMin === 'number' ? clampMagnetGap(untilOffsetMin) : 0;
  return {
    period, edge, ...(offset > 0 ? { offsetMin: offset } : {}),
    ...(edge === 'before' && period === 'maghrib' && (raw as HabitMagnet).fromAdhan === true ? { fromAdhan: true } : {}),
    ...(rangeOk ? { untilPeriod, ...(untilOffset > 0 ? { untilOffsetMin: untilOffset } : {}) } : {}),
  };
}

export function sanitizeHabitId(rawId: string): string {
  return sanitizeIdToken(rawId, 'hab');
}

export function sanitizeDynamicHabit(rawInput: Partial<DynamicHabit> | null | undefined, previous?: DynamicHabit): DynamicHabit {
  const raw: Partial<DynamicHabit> = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const id = sanitizeHabitId(String(raw.id ?? '').trim() || `hab_${Date.now().toString(36)}`);
  const title = String(raw.title ?? '').trim().slice(0, 100) || 'عادة يومية';
  const status: DynamicHabitStatus = raw.status === 'planned' ? 'planned' : 'active';
  const rawAnchor: DynamicHabitAnchor =
    raw.anchor && VALID_HABIT_ANCHORS.includes(raw.anchor) ? raw.anchor : 'any-free-slot';
  const durationMin = clampHabitDuration(raw.durationMin);
  const daysOfWeek = Array.isArray(raw.daysOfWeek)
    ? Array.from(
        new Set(
          raw.daysOfWeek
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        )
      ).sort((a, b) => a - b)
    : undefined;
  const completedDates: string[] = [];
  if (Array.isArray(raw.completedDates)) {
    for (const d of raw.completedDates) {
      const s = String(d ?? '').trim();
      if (DATE_KEY_RE.test(s) && !completedDates.includes(s)) {
        completedDates.push(s);
      }
    }
  }
  completedDates.sort();
  let cleanDailyOverrides: DynamicHabit['dailyOverrides'];
  if (raw.dailyOverrides && typeof raw.dailyOverrides === 'object' && !Array.isArray(raw.dailyOverrides)) {
    const entries = Object.entries(raw.dailyOverrides)
      .filter(([dateKey, ov]) => DATE_KEY_RE.test(dateKey) && ov && typeof ov === 'object')
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14);
    const out: NonNullable<DynamicHabit['dailyOverrides']> = {};
    for (const [dateKey, ov] of entries) {
      const startMin =
        typeof ov.startMin === 'number' && Number.isFinite(ov.startMin) && ov.startMin >= 0 && ov.startMin < 1440
          ? Math.round(ov.startMin)
          : undefined;
      const ovDur =
        typeof ov.durationMin === 'number' && Number.isFinite(ov.durationMin)
          ? clampHabitDuration(ov.durationMin, durationMin)
          : undefined;
      const unplaced = ov.unplaced === true ? true : undefined;
      const updatedAtMs =
        typeof ov.updatedAtMs === 'number' && Number.isFinite(ov.updatedAtMs)
          ? Math.round(ov.updatedAtMs)
          : undefined;
      const ovAnchor: DynamicHabitAnchor | undefined =
        ov.anchor && VALID_HABIT_ANCHORS.includes(ov.anchor) ? ov.anchor : undefined;
      if (startMin !== undefined || unplaced) {
        out[dateKey] = {
          ...(ovAnchor ? { anchor: ovAnchor } : {}),
          ...(startMin !== undefined ? { startMin } : {}),
          ...(ovDur !== undefined ? { durationMin: ovDur } : {}),
          ...(unplaced ? { unplaced: true } : {}),
          ...(ov.keepLink === true && startMin !== undefined ? { keepLink: true } : {}),
          ...(updatedAtMs !== undefined ? { updatedAtMs } : {}),
        };
      }
    }
    if (Object.keys(out).length > 0) {
      cleanDailyOverrides = out;
    }
  }
  const cadence: HabitCadence | undefined =
    raw.cadence === 'daily' || raw.cadence === 'weekly' || raw.cadence === 'biweekly' || raw.cadence === 'monthly'
      ? raw.cadence
      : undefined;
  const dayOfMonth =
    cadence === 'monthly' && Number.isFinite(Number(raw.dayOfMonth))
      ? clampInt(raw.dayOfMonth, 1, 31, 1)
      : undefined;
  // Kept only as a pair: without a start date the habit falls back to its day of the month.
  const hasInterval =
    cadence === 'monthly' && Number(raw.intervalDays) >= 2 &&
    typeof raw.intervalStartIso === 'string' && DATE_KEY_RE.test(raw.intervalStartIso);
  const biweeklyStartIso =
    cadence === 'biweekly' && typeof raw.biweeklyStartIso === 'string' && DATE_KEY_RE.test(raw.biweeklyStartIso)
      ? raw.biweeklyStartIso
      : undefined;
  const biweeklyWeekStart = cadence === 'biweekly' && raw.biweeklyWeekStart === 6 ? (6 as const) : undefined;
  const fixedTime24 =
    typeof raw.fixedTime24 === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(raw.fixedTime24)
      ? raw.fixedTime24.padStart(5, '0')
      : undefined;
  // A fixed time always wins, so a leftover magnet must not come back when that time is later cleared.
  const { anchor, magnet } = migrateSunHabit({
    anchor: rawAnchor,
    magnet: fixedTime24 ? undefined : sanitizeHabitMagnet(raw.magnet ?? prayerOffsetMagnet(rawAnchor, raw.anchorOffsetMin)),
    fixedTime24,
  });
  const suhoorPolicy = sanitizeSuhoorPolicy(raw.suhoorPolicy);
  return {
    id,
    title,
    status,
    anchor,
    durationMin,
    ...(cadence ? { cadence } : {}),
    ...(cadence && cadence !== 'daily' && raw.upcomingLeadDays !== undefined
      ? { upcomingLeadDays: habitLeadDays(raw.upcomingLeadDays) } : {}),
    ...(dayOfMonth !== undefined ? { dayOfMonth } : {}),
    ...(hasInterval ? { intervalDays: clampInt(raw.intervalDays, 2, 365, 30), intervalStartIso: String(raw.intervalStartIso) } : {}),
    ...(biweeklyStartIso ? { biweeklyStartIso } : {}),
    ...(biweeklyWeekStart !== undefined ? { biweeklyWeekStart } : {}),
    ...(fixedTime24 ? { fixedTime24 } : {}),
    ...(magnet ? { magnet } : {}),
    ...(daysOfWeek && daysOfWeek.length > 0 && cadence !== 'daily' && cadence !== 'monthly' ? { daysOfWeek } : {}),
    ...(raw.skipOnFasting ? { skipOnFasting: true } : {}),
    ...(raw.reminderOnly === true ? { reminderOnly: true } : {}),
    ...(raw.lockMerge === true ? { lockMerge: true } : {}),
    ...(suhoorPolicy ? { suhoorPolicy } : {}),
    completedDates: completedDates.slice(-60),
    ...(previous && habitResilienceFields(previous)),
    ...habitResilienceFields(raw),
    ...cleanHabitStamps(raw),
    ...(cleanDailyOverrides ? { dailyOverrides: cleanDailyOverrides } : {}),
  };
}
