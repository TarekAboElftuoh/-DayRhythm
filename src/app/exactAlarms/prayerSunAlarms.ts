import { formatMinutes12h } from '../../engines/prayerEngine';
import { buildSleepAlarmEntries } from '../../engines/rhythm/nativeAlarms';
import { WAKE_NATIVE_KIND } from '../alertAudioPolicy';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import { hasActiveRedSunWindow, sunlightAlertMetadata, sunStartLineAr } from '../sunlightKeys';
import { resolveSuhoorStartMin } from '../../engines/rhythm/timelineIntervals';
import { EVENING_SUN_LEAD_MIN, eveningSunStartMin, visibleSunSessions } from '../../engines/sunlight/sunlightTimelineBlocks';
import { bedtimesFrom, civilMinute, daytimeCoreOf } from '../../engines/rhythm/sleepHabitWindow';
import { SUHOOR_EMOJI, SUHOOR_TITLE_AR } from './alarmLabels';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry } from './types';

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Builds obligatory prayer anchor alarms and fallback Maghrib/red-sun solar alarms. */
export function buildPrayerAndSolarAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx): ExactAlarmEntry[] {
  if (!input.includePrayerAnchors) return [];
  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, snoozeMinutes, msForMinuteToday } = ctx;

  for (const p of input.prayers) {
    if (!p.isObligatory) continue;
    const triggerAtMs = msForMinuteToday(p.alarmMinutes);
    if (triggerAtMs > nowMs + 1_000) {
      alarms.push({
        id: `prayer_${input.todayCairoIso}_${p.id}`,
        occurrenceKey: buildOccurrenceKey(`prayer_${p.id}`, input.todayCairoIso, p.alarmMinutes),
        kind: 'prayer',
        title: `${p.emojiPair} ${p.nameAr}`,
        body:
          input.lifeProfile.adhanLeadMinutes > 0
            ? `متبقي ${input.lifeProfile.adhanLeadMinutes} د على أذان ${p.nameAr} (${formatMinutes12h(p.adhanMinutes, 'ar')})`
            : `حان الآن موعد أذان ${p.nameAr} (${formatMinutes12h(p.adhanMinutes, 'ar')})`,
        triggerAtMs,
        snoozeMinutes,
      });
    }
    if (p.id === 'maghrib' && !hasActiveRedSunWindow(input.sunlightSettings.enabled, input.sunlightSessions) && !input.lowEnergyActive) {
      const redSunMin = eveningSunStartMin(p.adhanMinutes);
      const rsTriggerAtMs = msForMinuteToday(redSunMin);
      if (rsTriggerAtMs > nowMs + 1_000) {
        alarms.push({
          id: `solar_redsun_${input.todayCairoIso}`,
          occurrenceKey: buildOccurrenceKey('redSun', input.todayCairoIso, redSunMin),
          kind: 'prayer',
          title: '🌇 ☀️ الشمس الحمراء',
          body: `نافذة شمس المساء — الغروب بعد ~${EVENING_SUN_LEAD_MIN} دقيقة (${formatMinutes12h(redSunMin, 'ar')})`,
          triggerAtMs: rsTriggerAtMs,
          snoozeMinutes,
        });
      }
      const magTrigger = msForMinuteToday(p.adhanMinutes);
      if (magTrigger > nowMs + 1_000) {
        alarms.push({
          id: `solar_maghrib_${input.todayCairoIso}`,
          occurrenceKey: buildOccurrenceKey('maghrib_solar', input.todayCairoIso, p.adhanMinutes),
          kind: 'prayer',
          title: '🌆 غروب الشمس',
          body: `وقت الغروب والمغرب (${formatMinutes12h(p.adhanMinutes, 'ar')})`,
          triggerAtMs: magTrigger,
          snoozeMinutes,
        });
      }
    }
  }
  return alarms;
}

/** Post-Dhuhr nap wake-up. Only the nap entry: wake/bed come from buildWakeAndSuhoorAlarms. */
export function buildNapAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx): ExactAlarmEntry[] {
  return buildSleepAlarmEntries({
    plan: input.dailyRhythmPlan,
    todayIso: input.todayCairoIso,
    nowMs: ctx.nowMs,
    snoozeMinutes: ctx.snoozeMinutes,
    msForMinuteToday: ctx.msForMinuteToday,
  })
    .filter((a) => a.kind === 'sleep_nap_wake')
    .map((a) => ({ ...a, kind: 'event' as const, soundFamily: 'wake' }));
}

/** Builds sunlight session start/end alarms. */
export function buildSunlightAlarms(
  input: BuildExactAlarmsInput,
  ctx: AlarmBuildCtx,
  sunlightDeferred: boolean
): ExactAlarmEntry[] {
  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;

  const sessions = visibleSunSessions(input.sunlightSessions, {
    enabled: input.sunlightSettings.enabled,
    deferredByTravel: sunlightDeferred,
    quietDay: input.lowEnergyActive,
  });
  for (const session of sessions) {
    const alertMin = session.alertMinutes ?? session.startMinutes;
    const startTriggerAtMs = msForMinuteToday(alertMin);
    if (startTriggerAtMs > nowMs + 1_000 && !isSilencedAt(alertMin, startTriggerAtMs)) {
      alarms.push({
        id: `sunlight_start_${input.todayCairoIso}_${session.id}`,
        ...sunlightAlertMetadata('start', session, input.todayCairoIso),
        kind: 'event',
        title: `${session.emoji} ${sunStartLineAr(session.labelAr, session.startMinutes - alertMin)}`,
        body: `${session.descAr} · ${formatMinutes12h(session.startMinutes, 'ar')} (${session.durationMinutes} د)`,
        triggerAtMs: startTriggerAtMs,
        snoozeMinutes,
      });
    }
    const endTriggerAtMs = msForMinuteToday(session.endMinutes);
    if (endTriggerAtMs > nowMs + 1_000 && !isSilencedAt(session.endMinutes, endTriggerAtMs)) {
      alarms.push({
        id: `sunlight_end_${input.todayCairoIso}_${session.id}`,
        ...sunlightAlertMetadata('end', session, input.todayCairoIso),
        kind: 'event',
        title: `${session.emoji} انتهت جلسة ${session.labelAr}`,
        body: `اكتملت مدة التعرّض للشمس (${formatMinutes12h(session.endMinutes, 'ar')})`,
        triggerAtMs: endTriggerAtMs,
        snoozeMinutes,
      });
    }
  }
  return alarms;
}

/** Builds wake-up and bedtime alarms (rolling to tomorrow once passed) and today's suhoor alarm. */
export function buildWakeAndSuhoorAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx): ExactAlarmEntry[] {
  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, snoozeMinutes, msForMinuteToday } = ctx;
  const wakeEnabled = input.lifeProfile.enableWakeAlarm !== false;
  const wakeMin = input.dailyRhythmPlan.dayStartMin;
  const fajrMin = input.prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const rawSuhoorMin = resolveSuhoorStartMin(input.dailyRhythmPlan, input.lifeProfile, fajrMin);
  const suhoorMin = input.dailyRhythmPlan.isFastingToday && rawSuhoorMin < fajrMin ? rawSuhoorMin : null;
  const isCombinedSuhoor = wakeEnabled && suhoorMin === wakeMin;

  /** Queues the first minute still ahead (1440+ is tomorrow); no sleep filter, so bedtime is not self-silenced. */
  const pushNext = (prefix: string, minutes: number[], text: (min: number, rolled: boolean) => [string, string]) => {
    const next = minutes.find((m) => msForMinuteToday(m) > nowMs + 1_000);
    if (next === undefined) return;
    const { occurrenceIso: iso, minute: min } = civilMinute(input.todayCairoIso, next);
    const triggerAtMs = msForMinuteToday(next);
    const [title, body] = text(min, next >= 1440);
    // The web bedtime checker keys on the wrapped minute-of-day.
    const occurrenceKey = buildOccurrenceKey(prefix, iso, min);
    // Bedtime is vibrate-only; the wake alarm rings.
    const muted = prefix === 'sleep' ? { muted: true } : {};
    alarms.push({ id: `${prefix}_${iso}`, kind: prefix === 'wake' ? WAKE_NATIVE_KIND : 'event', title, body, triggerAtMs, snoozeMinutes, occurrenceKey, ...muted });
  };

  if (wakeEnabled) {
    // Tomorrow's wake is its own minute: the Suhoor one when tomorrow is a fast.
    pushNext('wake', [wakeMin, 1440 + input.dailyRhythmPlan.wakeMin], (min, rolled) => {
      const combined = rolled ? input.dailyRhythmPlan.suhoorStartMin === min : isCombinedSuhoor;
      return combined
        ? ['⏰ منبه الاستيقاظ والسحور', `حان وقت الاستيقاظ والسحور قبل الفجر (${formatMinutes12h(min, 'ar')})`]
        : ['⏰ منبه الاستيقاظ', `حان وقت الاستيقاظ لبداية يومك (${formatMinutes12h(min, 'ar')})`];
    });
  }
  // The long daytime sleep after a night shift is silent, so it needs its own wake-up.
  const core = wakeEnabled ? daytimeCoreOf(input.dailyRhythmPlan) : undefined;
  if (core && msForMinuteToday(core[1]) > nowMs + 1_000) {
    alarms.push({
      id: `wake_core_${input.todayCairoIso}`,
      occurrenceKey: buildOccurrenceKey('wake_core', input.todayCairoIso, core[1]),
      kind: WAKE_NATIVE_KIND,
      title: '⏰ منبه الاستيقاظ',
      body: `انتهى نومك الأساسي النهاري (${formatMinutes12h(core[1], 'ar')})`,
      triggerAtMs: msForMinuteToday(core[1]),
      snoozeMinutes,
    });
  }
  const bedtimes = bedtimesFrom(input.dailyRhythmPlan);
  const nextNights = bedtimesFrom(input.tomorrow?.plan ?? { ...input.dailyRhythmPlan, previousBedtimeAbsMin: undefined }).map((m) => m + 1440);
  pushNext('sleep', [...bedtimes, ...nextNights], (min) => ['😴 حان وقت النوم', `موعد النوم الليلي (${formatMinutes12h(min, 'ar')})`]);

  // Suhoor never rolls over: tomorrow may not be a fasting day.
  if (suhoorMin !== null && !isCombinedSuhoor) {
    const triggerAtMs = msForMinuteToday(suhoorMin);
    if (triggerAtMs > nowMs + 1_000) {
      alarms.push({
        id: `suhoor_${input.todayCairoIso}`,
        occurrenceKey: buildOccurrenceKey('suhoor', input.todayCairoIso, suhoorMin),
        kind: WAKE_NATIVE_KIND,
        title: `${SUHOOR_EMOJI} ${SUHOOR_TITLE_AR}`,
        body: `حان وقت الاستيقاظ للسحور (${formatMinutes12h(suhoorMin, 'ar')})`,
        triggerAtMs,
        snoozeMinutes,
      });
    }
  }
  return alarms;
}
