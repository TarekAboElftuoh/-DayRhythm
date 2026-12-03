import type { SunlightSessionId } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { buildSleepAlarmEntries } from '../../engines/rhythm/nativeAlarms';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import { resolveSuhoorStartMin } from '../../engines/rhythm/timelineIntervals';
import { SUN_SESSION_FAMILY } from '../../engines/audio/soundRegistry';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry } from './types';

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Builds obligatory prayer anchor alarms and fallback Maghrib/red-sun solar alarms. */
export function buildPrayerAndSolarAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx): ExactAlarmEntry[] {
  if (!input.includePrayerAnchors) return [];
  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, snoozeMinutes, msForMinuteToday, isMutedByQuietModeAt } = ctx;

  for (const p of input.prayers) {
    if (!p.isObligatory) continue;
    const triggerAtMs = msForMinuteToday(p.alarmMinutes);
    if (triggerAtMs > nowMs + 1_000 && (!isMutedByQuietModeAt(triggerAtMs) || input.adhanOverrideSilent)) {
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
    const hasActiveEveningSunlight =
      input.sunlightSettings.enabled && input.sunlightSessions.some((s) => s.id === 'evening' && s.enabled);
    if (p.id === 'maghrib' && !hasActiveEveningSunlight && !input.lowEnergyActive) {
      // Evening sunlight window start — Maghrib − 30, same as sunlightEngine.ts (old redSunMinutes collided with Maghrib).
      const redSunMin = p.adhanMinutes - 30;
      const rsTriggerAtMs = msForMinuteToday(redSunMin);
      if (rsTriggerAtMs > nowMs + 1_000 && !isMutedByQuietModeAt(rsTriggerAtMs)) {
        alarms.push({
          id: `solar_redsun_${input.todayCairoIso}`,
          occurrenceKey: buildOccurrenceKey('redSun', input.todayCairoIso, redSunMin),
          kind: 'prayer',
          title: '🌇 ☀️ الشمس الحمراء',
          body: `نافذة شمس المساء — الغروب بعد ~30 دقيقة (${formatMinutes12h(redSunMin, 'ar')})`,
          triggerAtMs: rsTriggerAtMs,
          snoozeMinutes,
        });
      }
      const magTrigger = msForMinuteToday(p.adhanMinutes);
      if (magTrigger > nowMs + 1_000 && !isMutedByQuietModeAt(magTrigger)) {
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
    .filter((a) => a.kind === 'sleep_nap_wake' && !ctx.isMutedByQuietModeAt(a.triggerAtMs))
    .map((a) => ({ ...a, kind: 'event' as const, soundFamily: 'wake' }));
}

/** Builds sunlight session start/end alarms, omitting start alerts replaced by fused habits. */
export function buildSunlightAlarms(
  input: BuildExactAlarmsInput,
  ctx: AlarmBuildCtx,
  fusedSessionIds: Set<SunlightSessionId>,
  sunlightDeferred: boolean
): ExactAlarmEntry[] {
  if (!input.sunlightSettings.enabled || sunlightDeferred || input.lowEnergyActive) return [];
  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;

  for (const session of input.sunlightSessions) {
    if (!session.enabled || session.isCloudBlocked) continue;
    const startTriggerAtMs = msForMinuteToday(session.alertMinutes);
    // Fused session: its "start" alert is replaced by the fused habit alarm (lead/end stay untouched).
    const startFused = fusedSessionIds.has(session.id) && session.leadMinutes <= 0;
    if (!startFused && startTriggerAtMs > nowMs + 1_000 && !isSilencedAt(session.alertMinutes, startTriggerAtMs)) {
      alarms.push({
        id: `sunlight_start_${input.todayCairoIso}_${session.id}`,
        occurrenceKey:
          session.leadMinutes > 0
            ? buildOccurrenceKey(`sunlight_lead_${session.id}`, input.todayCairoIso, session.alertMinutes)
            : buildOccurrenceKey(`sunlight_start_${session.id}`, input.todayCairoIso, session.startMinutes),
        soundFamily: SUN_SESSION_FAMILY[session.id],
        kind: 'event',
        title: session.leadMinutes > 0 ? `${session.emoji} ${session.labelAr} بعد ${session.leadMinutes} د` : `${session.emoji} ابدأ ${session.labelAr} الآن`,
        body: `${session.descAr} · ${formatMinutes12h(session.startMinutes, 'ar')} (${session.durationMinutes} د)`,
        triggerAtMs: startTriggerAtMs,
        snoozeMinutes,
      });
    }
    const endTriggerAtMs = msForMinuteToday(session.endMinutes);
    if (endTriggerAtMs > nowMs + 1_000 && !isSilencedAt(session.endMinutes, endTriggerAtMs)) {
      alarms.push({
        id: `sunlight_end_${input.todayCairoIso}_${session.id}`,
        occurrenceKey: buildOccurrenceKey(`sunlight_end_${session.id}`, input.todayCairoIso, session.endMinutes),
        soundFamily: 'sunlight_end',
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
  const { nowMs, snoozeMinutes, msForMinuteToday, isMutedByQuietModeAt } = ctx;
  const wakeEnabled = input.lifeProfile.enableWakeAlarm !== false;
  const wakeMin = input.dailyRhythmPlan.dayStartMin;
  const fajrMin = input.prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const rawSuhoorMin = resolveSuhoorStartMin(input.dailyRhythmPlan, input.lifeProfile, fajrMin);
  const suhoorMin = input.dailyRhythmPlan.isFastingToday && rawSuhoorMin < fajrMin ? rawSuhoorMin : null;
  const isCombinedSuhoor = wakeEnabled && suhoorMin === wakeMin;

  /** Queues today's minute, or once passed `rollMin` tomorrow; quiet mode only, so bedtime is not self-silenced. */
  const pushNext = (prefix: string, todayMin: number, rollMin: number, text: (min: number, rolled: boolean) => [string, string]) => {
    const todayMs = msForMinuteToday(todayMin);
    const rolled = todayMs <= nowMs + 1_000;
    const triggerAtMs = rolled ? msForMinuteToday(rollMin + 1440) : todayMs;
    if (triggerAtMs <= nowMs + 1_000 || isMutedByQuietModeAt(triggerAtMs)) return;
    const iso = rolled ? addDaysIso(input.todayCairoIso, 1) : input.todayCairoIso;
    const min = rolled ? rollMin : todayMin;
    const [title, body] = text(min, rolled);
    // The web bedtime checker keys on the wrapped minute-of-day.
    const occurrenceKey = buildOccurrenceKey(prefix, iso, ((min % 1440) + 1440) % 1440);
    alarms.push({ id: `${prefix}_${iso}`, kind: 'event', title, body, triggerAtMs, snoozeMinutes, occurrenceKey });
  };

  if (wakeEnabled) {
    // Tomorrow's wake is its own minute: the Suhoor one when tomorrow is a fast.
    pushNext('wake', wakeMin, input.dailyRhythmPlan.wakeMin, (min, rolled) => {
      const combined = rolled ? input.dailyRhythmPlan.suhoorStartMin === min : isCombinedSuhoor;
      return combined
        ? ['⏰ منبه الاستيقاظ والسحور', `حان وقت الاستيقاظ والسحور قبل الفجر (${formatMinutes12h(min, 'ar')})`]
        : ['⏰ منبه الاستيقاظ', `حان وقت الاستيقاظ لبداية يومك (${formatMinutes12h(min, 'ar')})`];
    });
  }
  const bedMin = input.dailyRhythmPlan.bedtimeMin;
  pushNext('sleep', bedMin, bedMin, () => ['😴 حان وقت النوم', `موعد النوم الليلي (${formatMinutes12h(bedMin, 'ar')})`]);

  // Suhoor never rolls over: tomorrow may not be a fasting day.
  if (suhoorMin !== null && !isCombinedSuhoor) {
    const triggerAtMs = msForMinuteToday(suhoorMin);
    if (triggerAtMs > nowMs + 1_000 && !isMutedByQuietModeAt(triggerAtMs)) {
      alarms.push({
        id: `suhoor_${input.todayCairoIso}`,
        occurrenceKey: buildOccurrenceKey('suhoor', input.todayCairoIso, suhoorMin),
        kind: 'event',
        title: '🌙 منبه السحور',
        body: `حان وقت الاستيقاظ للسحور (${formatMinutes12h(suhoorMin, 'ar')})`,
        triggerAtMs,
        snoozeMinutes,
      });
    }
  }
  return alarms;
}
