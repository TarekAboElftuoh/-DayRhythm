import type { MedicationItem } from '../../types/dayrhythm';
import { formatMinutes24h } from '../../engines/prayerEngine';
import { computeEarliestSafeDoseAtMs } from '../../engines/rhythm/medicationSafety';
import { weekdayOfIso } from '../../engines/prayer/prayerWindows';
import { buildMedDayContext, realCourseEnd } from '../../engines/rhythm/medDayContext';
import { buildMedicationAlarmEntries } from '../../engines/rhythm/nativeAlarms';
import { isFastingDay } from '../../engines/rhythm/seasonalSleep';
import { addDaysIso } from '../../engines/schedule/travelPause';
import { loadSpecialFastDecisions } from '../../utils/specialFastDecisions';
import { sanitizeEmojis } from '../capsuleTextHelpers';
import type { BuildExactAlarmsInput, ExactAlarmEntry, TomorrowAlarmDay } from './types';

/** Fasting days named ahead, so a dose renewed weeks later still moves out of the fast. */
const FASTING_DAYS_AHEAD = 60;
/** One slot of the 120 is the renewal reminder: from here the batch may have dropped doses. */
const FULL_BATCH = 119;
const DATE = '{date}';

interface NativeDose {
  time: string;
  /** Alarm id and occurrence key with {date} for the day: Android fills it in, so both sides agree. */
  id: string;
  key: string;
  body: string;
  doseTime24: string;
  muted: boolean;
}

/** One-off state (logs, stock, intervals, dates) must not leak into a rule that repeats. */
function repeatingOnly(med: MedicationItem): MedicationItem {
  return {
    id: med.id, name: med.name, time24: med.time24, times24: med.times24,
    fastingPolicy: med.fastingPolicy, doseAnchors: med.doseAnchors,
    doseNote: '', takenDateKey: '', calendarEventId: '',
  };
}

function dosesOn(input: BuildExactAlarmsInput, day: TomorrowAlarmDay, med: MedicationItem, isFasting: boolean): NativeDose[] {
  const ctx = buildMedDayContext({
    dateIso: day.iso, prayers: day.prayers, plan: day.plan, profile: input.lifeProfile, isFasting,
  });
  return buildMedicationAlarmEntries({
    ...ctx,
    medications: [repeatingOnly(med)],
    todayIso: day.iso,
    nowMs: -60_000,
    snoozeMinutes: 5,
    // A rule names one civil date, so a dose due after midnight is planned at 23:55 of its evening until the app opens.
    msForMinuteToday: (min) => Math.min(min, 1435) * 60_000,
    isSilencedAt: (min) => ctx.isAsleepAt(min),
  }).map((alarm) => {
    const keyDate = alarm.occurrenceKey.lastIndexOf(`_${day.iso}_`) + 1;
    return {
      time: formatMinutes24h(alarm.triggerAtMs / 60_000),
      id: `med_${DATE}${alarm.id.slice(4 + day.iso.length)}`,
      key: `${alarm.occurrenceKey.slice(0, keyDate)}${DATE}${alarm.occurrenceKey.slice(keyDate + day.iso.length)}`,
      body: sanitizeEmojis(alarm.body, 2),
      doseTime24: alarm.doseTime24,
      muted: Boolean(alarm.muted),
    };
  });
}

function fastingDatesAfter(input: BuildExactAlarmsInput, fromIso: string): string[] {
  const decisions = loadSpecialFastDecisions();
  return Array.from({ length: FASTING_DAYS_AHEAD }, (_, i) => addDaysIso(fromIso, i)).filter((iso) =>
    isFastingDay({
      weekday: weekdayOfIso(iso) ?? 0,
      fastingDays: input.lifeProfile.fastingDays,
      dateIso: iso,
      timeZone: input.activeTimeZone,
      fastingOverride: decisions[iso] ?? 'auto',
    }));
}

/** Last date whose doses this batch holds in full. Android only plans the dates after it. */
function coveredThrough(lastIso: string, alarms: ExactAlarmEntry[]): string {
  if (alarms.length < FULL_BATCH) return lastIso;
  const dates = alarms.filter((a) => a.kind === 'medication').map((a) => a.id.slice(4, 14)).sort();
  const lastDose = dates.at(-1);
  return lastDose ? addDaysIso(lastDose, -1) : lastIso;
}

/**
 * Repeating medication rules for Android, which renews doses from them while the app stays closed.
 * Prayer-linked doses use the last planned day's clock. Notes and stock are left out on purpose: the
 * rules sit in storage that is readable before the first unlock.
 */
export function buildNativeMedRules(input: BuildExactAlarmsInput, alarms: ExactAlarmEntry[]): string | null {
  const day = input.laterAlarmDays?.at(-1) ?? input.tomorrow;
  if (!day) return null;
  const { active, deferredMedIds, returnDate } = input.travelState;
  const snooze = input.lifeProfile.defaultSnoozeMinutes;
  const meds = input.medications
    .map((med) => {
      const paused = Boolean(active && deferredMedIds?.includes(med.id));
      return {
        id: med.id,
        name: med.name,
        minimumDoseIntervalMinutes: med.minimumDoseIntervalMinutes,
        earliestSafeDoseAtMs: computeEarliestSafeDoseAtMs({ med }),
        title: sanitizeEmojis(`💊 موعد الجرعة: ${med.name}`, 2),
        active: !paused || Boolean(returnDate),
        days: med.daysOfWeek ?? [],
        start: med.createdDate ?? '',
        end: realCourseEnd(med),
        pausedUntil: paused ? returnDate ?? '' : '',
        doses: dosesOn(input, day, med, false),
        fastDoses: dosesOn(input, day, med, true),
      };
    })
    .filter((med) => med.doses.length > 0 || med.fastDoses.length > 0);
  const covered = coveredThrough(day.iso, alarms);
  return JSON.stringify({
    timeZone: input.activeTimeZone,
    snoozeMinutes: snooze === 10 || snooze === 15 ? snooze : 5,
    coveredThrough: covered,
    fastingDates: meds.length ? fastingDatesAfter(input, addDaysIso(covered, 1)) : [],
    meds,
  });
}
