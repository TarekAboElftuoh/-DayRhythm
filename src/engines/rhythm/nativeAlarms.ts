import {
  CreativeActivityItem, CreativeActivityPlacement, CreativeCadence, DailyRhythmPlan,
  DynamicHabit, DynamicHabitAnchor, FreeTimeSlot, FreeWindow, GeoLocation,
  GoogleCalendarEventItem, HydrationScheduleSlot, LifeProfile,
  MedicationFastingPolicy, MedicationItem, MemoryCategory, MemoryItem, PrayerTimeItem,
  ResolvedHabitPlacement, ScheduleBlock, SeasonalSleepGuidance, SeasonalSleepMode,
  SeasonalSleepPhase, SeasonalSleepPlan, TodayCalendarMeta, TomorrowAlertInfo, TravelState, WeatherHydrationInfo,
} from '../../types/dayrhythm';
import {
  calculateEgyptianPrayerTimes, formatMinutes12h, formatMinutes24h,
  formatTime24To12h, getSpecialFastDay, parseIsoToTimeZoneInfo,
} from '../prayerEngine';
import { buildOccurrenceKey } from './occurrenceKey';
import type { NativeMedicationSafetyFields } from '../../services/nativeBridgeTypes';
import { MEDICATION_FOLLOW_UP_MINUTES } from '../../types/rhythm/waveOne';
import { wrap1440 } from './constants';
import { doseAxisMin } from './lateDose';
import { addDaysIso } from '../schedule/travelPause';
import { isDoseTakenOn, isMedActiveOn, medDoseKeys } from './medDayContext';
import { buildNativeMedicationSafetyFields, isMinuteInSanctuary, planMedicationDoseFollowUp } from './medicationSafety';
import {
  doseTimingNoteAr, resolveMedicationDosesForDay, wasDoseDeferredByFasting,
  type ResolvedMedicationDose, type ResolveMedicationDosesOptions,
} from './medicationSchedule';

export interface NativeMedicationAlarmEntry extends NativeMedicationSafetyFields {
  id: string;
  kind: 'medication';
  title: string;
  body: string;
  triggerAtMs: number;
  snoozeMinutes: number;
  medicationId: string;
  doseTime24: string;
  occurrenceKey: string;
  /** Dose inside sleep: vibrate only. */
  muted?: boolean;
}

/** The recurring slot stays fixed when prayer, fasting or a collision moves the trigger. */
export function medOccurrenceKey(medId: string, dose: ResolvedMedicationDose, dateIso: string): string {
  const [hour, minute] = dose.originalTime24.split(':').map(Number);
  return buildOccurrenceKey(`med_${medId}`, dateIso, hour * 60 + minute);
}

/**
 * Builds today's Android AlarmManager medication payloads using shifted fasting-day times
 * while keeping original recurring times untouched. A dose during sleep is muted, never dropped.
 */
export function buildMedicationAlarmEntries(params: ResolveMedicationDosesOptions & {
  medications: MedicationItem[];
  todayIso: string;
  nowMs: number;
  snoozeMinutes: number;
  travelState?: TravelState;
  /** True when today was an auto-fasting day switched to normal mid-day. */
  fastingBrokenToday?: boolean;
  /** Optional guard so a mid-day fast-break catch-up alarm fires at most once. */
  /** Today's own build: also holds last night's dose that rings after midnight. Later days leave it to the day before. */
  carryLastNight?: boolean;
  isOccurrenceSuppressed?: (occurrenceKey: string) => boolean;
  msForMinuteToday: (targetMin: number) => number;
  isSilencedAt: (minOfDay: number, triggerAtMs: number) => boolean;
}): NativeMedicationAlarmEntry[] {
  const alarms: NativeMedicationAlarmEntry[] = [];

  // `dayIso` owns the doses; `minuteOf` is when they ring, counted from today's midnight.
  const addDay = (dayIso: string, minuteOf: (dose: ResolvedMedicationDose) => number | undefined) => { for (const med of params.medications) {
    if (!isMedActiveOn(med, dayIso, params.travelState)) continue;
    const isMulti = medDoseKeys(med).length > 1;

    for (const dose of resolveMedicationDosesForDay(med, { ...params, dateIso: dayIso }).doses) {
      const ringMin = minuteOf(dose);
      if (ringMin === undefined || isDoseTakenOn(med, dayIso, dose.originalTime24)) continue;
      const occurrenceKey = medOccurrenceKey(med.id, dose, dayIso);
      const scheduledAtMs = params.msForMinuteToday(ringMin);
      const needsCatchUp =
        scheduledAtMs <= params.nowMs + 1_000 &&
        !params.isFastingToday &&
        Boolean(params.fastingBrokenToday) &&
        wasDoseDeferredByFasting(med, ringMin, params.fajrMin, params.maghribMin) &&
        !(params.isOccurrenceSuppressed?.(occurrenceKey) ?? false);
      if (scheduledAtMs <= params.nowMs + 1_000 && !needsCatchUp) continue;
      const triggerAtMs = needsCatchUp ? params.nowMs + 5_000 : scheduledAtMs;
      const stockLine =
        typeof med.remainingDoses === 'number' && med.remainingDoses >= 0
          ? `\n💊 الرصيد المتبقي: ${med.remainingDoses} جرعة`
          : '';
      const fastingSuffix = dose.wasShifted ? ' · (معدّل للصيام)' : '';
      const collisionSuffix = doseTimingNoteAr(dose) ? ` · ${doseTimingNoteAr(dose)}` : '';
      const alarmDoseId = med.doseAnchors?.[dose.originalTime24]
        ? `anchor_${dose.originalTime24}`
        : `${dose.effectiveTime24}${dose.collides ? `_${dose.originalTime24}` : ''}`;
      // Counted from the real ring: a catch-up after a broken fast rings later than its dose time.
      const followUpAxisMin = ringMin + Math.round((triggerAtMs - scheduledAtMs) / 60_000) + MEDICATION_FOLLOW_UP_MINUTES;
      const followUpMin = wrap1440(followUpAxisMin);
      const followUpDateIso = followUpAxisMin >= 1440 ? addDaysIso(params.todayIso, 1) : params.todayIso;
      const doseFollowUp = planMedicationDoseFollowUp({
        med,
        occurrenceKey,
        scheduledAtMs: triggerAtMs,
        dateIso: dayIso,
        doseKey: dose.originalTime24,
        isSanctuaryAt: (dueAtMs) =>
          params.isSilencedAt(followUpAxisMin, dueAtMs) ||
          isMinuteInSanctuary({
            minOfDay: followUpMin,
            prayers: params.anchorCtx?.prayers,
            profile: params.anchorCtx?.profile,
            dateIso: followUpDateIso,
          }),
      });
      const safety = buildNativeMedicationSafetyFields({ med, scheduledAtMs: triggerAtMs, doseFollowUp });
      alarms.push({
        id: `med_${dayIso}_${med.id}_${alarmDoseId}`,
        occurrenceKey,
        kind: 'medication',
        title: `💊 موعد الجرعة: ${med.name}`,
        body: `${med.doseNote ? `${med.doseNote} · ` : ''}${formatMinutes12h(ringMin % 1440, 'ar')}${fastingSuffix}${collisionSuffix}${stockLine}`,
        triggerAtMs,
        snoozeMinutes: params.snoozeMinutes,
        medicationId: med.id,
        doseTime24: isMulti ? dose.originalTime24 : '',
        ...safety,
        ...(params.isSilencedAt(ringMin, triggerAtMs) ? { muted: true } : {}),
      });
    }
  } };
  addDay(params.todayIso, doseAxisMin);
  // After midnight, last night's late dose may still be ahead.
  if (params.carryLastNight) addDay(addDaysIso(params.todayIso, -1), (dose) => dose.lastNightMin);

  return alarms;
}

export interface NativeSleepAlarmEntry {
  id: string;
  kind: 'sleep_bedtime' | 'sleep_wake' | 'sleep_post_fajr_wake' | 'sleep_nap_wake';
  title: string;
  body: string;
  triggerAtMs: number;
  snoozeMinutes: number;
  occurrenceKey: string;
}

/**
 * Builds Android AlarmManager payloads from the resolved DailyRhythmPlan
 * (bedtime wind-down, wake/Suhoor alarm, optional Post-Fajr recovery wake, and optional Post-Dhuhr nap wake).
 */
export function buildSleepAlarmEntries(params: {
  plan: DailyRhythmPlan;
  todayIso: string;
  nowMs: number;
  snoozeMinutes: number;
  msForMinuteToday: (targetMin: number) => number;
}): NativeSleepAlarmEntry[] {
  const { plan, todayIso, nowMs, snoozeMinutes, msForMinuteToday } = params;
  const alarms: NativeSleepAlarmEntry[] = [];

  const pushIfFuture = (
    id: string,
    kind: NativeSleepAlarmEntry['kind'],
    title: string,
    body: string,
    minuteOfDay: number
  ) => {
    const triggerAtMs = msForMinuteToday(minuteOfDay);
    if (triggerAtMs > nowMs + 1_000) {
      const occurrenceKey = buildOccurrenceKey(id.slice(0, id.lastIndexOf('_')), todayIso, minuteOfDay);
      alarms.push({ id, kind, title, body, triggerAtMs, snoozeMinutes, occurrenceKey });
    }
  };

  pushIfFuture(
    `sleep_wake_${todayIso}`,
    'sleep_wake',
    plan.suhoorStartMin !== null ? '🌙 استيقاظ السحور' : '⏰ استيقاظ الفجر',
    plan.suhoorStartMin !== null
      ? `وقت السحور (${formatMinutes12h(plan.wakeMin, 'ar')})`
      : `موعد الاستيقاظ قبل الفجر (${formatMinutes12h(plan.wakeMin, 'ar')})`,
    plan.wakeMin
  );

  pushIfFuture(
    `sleep_bed_${todayIso}`,
    'sleep_bedtime',
    '😴 موعد النوم',
    `بداية النوم الليلي (${formatMinutes12h(plan.bedtimeMin, 'ar')})`,
    plan.bedtimeMin
  );

  if (
    typeof plan.postFajrStartMin === 'number' &&
    typeof plan.postFajrEndMin === 'number' &&
    typeof plan.postFajrDurationMin === 'number' &&
    plan.postFajrDurationMin > 0
  ) {
    pushIfFuture(
      `sleep_post_fajr_wake_${todayIso}`,
      'sleep_post_fajr_wake',
      '🌅 نهاية تعويض الفجر',
      `انتهاء تعويض ما بعد الفجر قبل الشروق (${formatMinutes12h(plan.postFajrEndMin, 'ar')})`,
      plan.postFajrEndMin
    );
  }

  if (plan.qailulahStartMin !== null && plan.qailulahDurationMin > 0) {
    const napEndMin = wrap1440(plan.qailulahStartMin + plan.qailulahDurationMin);
    pushIfFuture(
      `sleep_nap_wake_${todayIso}`,
      'sleep_nap_wake',
      '🔋 نهاية القيلولة',
      `انتهاء قيلولة الظهر (${plan.qailulahDurationMin} د · ${formatMinutes12h(napEndMin, 'ar')})`,
      napEndMin
    );
  }

  return alarms;
}

