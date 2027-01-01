import {
  CreativeActivityItem, CreativeActivityPlacement, CreativeCadence, DailyRhythmPlan,
  DynamicHabit, DynamicHabitAnchor, FreeTimeSlot, FreeWindow, GeoLocation,
  GoogleCalendarEventItem, HydrationScheduleSlot, LifeProfile,
  MedicationFastingPolicy, MedicationItem, MemoryCategory, MemoryItem, PrayerTimeItem,
  ResolvedHabitPlacement, ScheduleBlock, SeasonalSleepGuidance, SeasonalSleepMode,
  SeasonalSleepPhase, SeasonalSleepPlan, TodayCalendarMeta, TomorrowAlertInfo, WeatherHydrationInfo,
} from '../../types/dayrhythm';
import {
  calculateEgyptianPrayerTimes, formatMinutes12h, formatMinutes24h,
  formatTime24To12h, getDateIsoInTimeZone, getNowMinutesInTimeZone, getSpecialFastDay, parseIsoToTimeZoneInfo,
} from '../prayerEngine';
import { durationForward, wrap1440 } from './constants';
import { closeDosePairs, DOSE_SPACING_NOTE_AR, hasConsecutiveDays } from './doseSpacing';
import { resolveScheduledMedAnchorMinutes, sleepDoseNight, type MedAnchorContext } from './medAnchorEdge';
import { zonedMinuteToEpochMs } from './zonedAlarmTime';

export function computeMedicationDaysLeft(
  remainingDoses: number,
  dosesPerDay: number,
  daysOfWeek?: number[]
): number {
  const safeDosesPerDay = Math.max(1, dosesPerDay);
  const daysPerWeek = daysOfWeek && daysOfWeek.length > 0 ? daysOfWeek.length : 7;
  const dailyRate = Math.max(0.14, (safeDosesPerDay * daysPerWeek) / 7);
  return remainingDoses / dailyRate;
}

export interface ResolveMedicationDosesOptions {
  dateIso?: string;
  timeZone?: string;
  isFastingToday: boolean;
  fajrMin: number;
  maghribMin: number;
  /** From buildMedDayContext; without them the plain Fajr-15 / Maghrib+15 times apply. */
  suhoorMin?: number;
  iftarMin?: number;
  anchorCtx?: MedAnchorContext;
}

export interface ResolvedMedicationDose {
  /** The saved clock string is the stable dose key. */
  originalTime24: string;
  effectiveTime24: string;
  effectiveMin: number;
  wasShifted: boolean;
  shiftTarget: 'before-fajr' | 'after-maghrib' | null;
  /** Shifted forward because a late prior dose would violate minimumDoseIntervalMinutes. */
  shiftedForInterval?: true;
  /** Before a bedtime after midnight: rings on the next civil date, logged on this one. */
  nextDay?: true;
  /** Last night's own ring of this dose, when it falls on this date after midnight. */
  lastNightMin?: number;
  /** Another dose of this medication lands on the same minute. */
  collides: boolean;
  /** Fasting or an anchor put it closer to another dose than the user's own interval. */
  tooClose?: true;
}

export const DOSE_COLLISION_NOTE_AR = 'أكثر من جرعة في نفس الوقت';

/** The one warning a dose carries; '' when its time is fine. */
export const doseTimingNoteAr = (dose: Pick<ResolvedMedicationDose, 'collides' | 'tooClose'>): string =>
  dose.collides ? DOSE_COLLISION_NOTE_AR : dose.tooClose ? DOSE_SPACING_NOTE_AR : '';

export interface ResolvedMedicationDaySchedule {
  med: MedicationItem;
  policy: MedicationFastingPolicy;
  doses: ResolvedMedicationDose[];
  skippedCount: number;
  /** Count of doses skipped specifically by fasting policy (excludes manual skips). */
  fastingSkippedCount: number;
}

/** True when a daytime dose would have been deferred to after-Maghrib or skipped while fasting. */
export function wasDoseDeferredByFasting(
  med: MedicationItem,
  doseMin: number,
  fajrMin: number,
  maghribMin: number
): boolean {
  if (doseMin < fajrMin || doseMin >= maghribMin) return false;
  const policy: MedicationFastingPolicy = med.fastingPolicy ?? 'auto-nearest';
  if (policy === 'skip' || policy === 'after-maghrib') return true;
  if (policy === 'auto-nearest') return doseMin - fajrMin >= maghribMin - doseMin;
  return false;
}

/**
 * Resolves today's effective medication doses without mutating the saved MedicationItem.
 * On fasting days, doses strictly inside [fajrMin, maghribMin) follow med.fastingPolicy (default 'auto-nearest').
 */
export function resolveMedicationDosesForDay(
  med: MedicationItem,
  options: ResolveMedicationDosesOptions
): ResolvedMedicationDaySchedule {
  const rawTimes =
    med.times24 && med.times24.length > 0
      ? med.times24
      : med.time24
        ? [med.time24]
        : [];
  const policy: MedicationFastingPolicy = med.fastingPolicy ?? 'auto-nearest';
  const suhoorShiftMin = options.suhoorMin ?? wrap1440(options.fajrMin - 15);
  const iftarShiftMin = options.iftarMin ?? wrap1440(options.maghribMin + 15);

  const doses: Array<Omit<ResolvedMedicationDose, 'collides'>> = [];
  let fastingSkippedCount = 0;

  for (const doseKey of rawTimes) {
    const m = doseKey.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) continue;
    const anchor = med.doseAnchors?.[doseKey];
    const anchorMin = anchor && options.anchorCtx ? resolveScheduledMedAnchorMinutes(anchor, options.anchorCtx) : null;
    const scheduledMin = anchorMin ?? (Number(m[1]) * 60 + Number(m[2]));
    const night = anchor && options.anchorCtx ? sleepDoseNight(anchor, options.anchorCtx) : {};
    const inFastingWindow = !night.nextDay &&
      options.isFastingToday && scheduledMin >= options.fajrMin && scheduledMin < options.maghribMin;

    if (!inFastingWindow || policy === 'unchanged') {
      doses.push({
        originalTime24: doseKey,
        effectiveTime24: anchorMin === null ? doseKey : formatMinutes24h(scheduledMin),
        effectiveMin: scheduledMin,
        wasShifted: false,
        shiftTarget: null,
        ...night,
      });
      continue;
    }

    if (policy === 'skip') {
      fastingSkippedCount += 1;
      continue;
    }

    let targetMin: number;
    let shiftTarget: 'before-fajr' | 'after-maghrib';
    if (policy === 'before-fajr') {
      targetMin = suhoorShiftMin;
      shiftTarget = 'before-fajr';
    } else if (policy === 'after-maghrib') {
      targetMin = iftarShiftMin;
      shiftTarget = 'after-maghrib';
    } else {
      // 'auto-nearest'
      const distFajr = scheduledMin - options.fajrMin;
      const distMaghrib = options.maghribMin - scheduledMin;
      if (distFajr < distMaghrib) {
        targetMin = suhoorShiftMin;
        shiftTarget = 'before-fajr';
      } else {
        targetMin = iftarShiftMin;
        shiftTarget = 'after-maghrib';
      }
    }

    doses.push({
      originalTime24: doseKey,
      effectiveTime24: formatMinutes24h(targetMin),
      effectiveMin: targetMin,
      wasShifted: true,
      shiftTarget,
      ...night,
    });
  }

  const axis = (d: Pick<ResolvedMedicationDose, 'effectiveMin' | 'nextDay'>) => d.effectiveMin + (d.nextDay ? 1440 : 0);
  // Decision #8: shift only the next untaken dose when a late prior take drops the gap below minimumDoseIntervalMinutes.
  const intervalMin = med.minimumDoseIntervalMinutes;
  if (options.dateIso && typeof intervalMin === 'number' && Number.isFinite(intervalMin) && intervalMin > 0 && med.doseLedger) {
    const last = Object.values(med.doseLedger)
      .filter((e) => Boolean(e?.dateKey && e?.doseKey) && Number.isFinite(e.takenAtMs) && e.takenAtMs > 0)
      .sort((a, b) => b.takenAtMs - a.takenAtMs)[0];
    if (last && last.dateKey === options.dateIso) {
      const tz = options.timeZone ?? 'Africa/Cairo';
      const priorMatch = /^(\d{1,2}):(\d{2})$/.exec(last.doseKey);
      const priorSchedMs = priorMatch
        ? zonedMinuteToEpochMs(last.dateKey, Number(priorMatch[1]) * 60 + Number(priorMatch[2]), tz)
        : 0;
      const isLateTake = priorSchedMs > 0 && last.takenAtMs > priorSchedMs + 60_000;
      const safeAtMs = last.takenAtMs + Math.round(intervalMin) * 60_000;
      const skippedOnDay = med.skippedDoseLog?.[options.dateIso] ?? [];
      const takenSet = new Set([
        ...(med.doseLog?.[options.dateIso] ?? []).map((e) => (e.endsWith('~') ? e.slice(0, -1) : e)),
        ...(med.takenDateKey === options.dateIso ? (med.takenDosesToday ?? []) : []),
        ...Object.values(med.doseLedger).filter((e) => e?.dateKey === options.dateIso && e.takenAtMs > 0).map((e) => e.doseKey),
      ]);
      const nextDose = isLateTake
        ? [...doses]
            .filter((d) => !skippedOnDay.includes(d.originalTime24) && !takenSet.has(d.originalTime24)
              && zonedMinuteToEpochMs(options.dateIso!, axis(d), tz) > last.takenAtMs)
            .sort((a, b) => axis(a) - axis(b))[0]
        : undefined;
      if (nextDose) {
        const schedMs = zonedMinuteToEpochMs(options.dateIso, axis(nextDose), tz);
        if (safeAtMs > schedMs && getDateIsoInTimeZone(tz, new Date(safeAtMs)) === options.dateIso) {
          const safeMin = getNowMinutesInTimeZone(tz, new Date(safeAtMs));
          nextDose.effectiveMin = safeMin;
          nextDose.effectiveTime24 = formatMinutes24h(safeMin);
          delete nextDose.nextDay;
          nextDose.shiftedForInterval = true;
        }
      }
    }
  }
  const perMinute = new Map<number, number>();
  for (const d of doses) perMinute.set(axis(d), (perMinute.get(axis(d)) ?? 0) + 1);
  const close = new Set(closeDosePairs(doses.map(axis), med.minimumDoseIntervalMinutes, hasConsecutiveDays(med.daysOfWeek))
    .map((pair) => pair.to));
  // Count collisions before removing manual skips so sibling alarm identities stay stable.
  const skipped = options.dateIso ? med.skippedDoseLog?.[options.dateIso] : undefined;
  const pending = doses.filter((d) => !skipped?.includes(d.originalTime24));
  return {
    med,
    policy,
    doses: pending.map((d) => ({ ...d, collides: (perMinute.get(axis(d)) ?? 0) > 1, ...(close.has(d.effectiveMin) ? { tooClose: true as const } : {}) })),
    skippedCount: fastingSkippedCount + doses.length - pending.length,
    fastingSkippedCount,
  };
}

