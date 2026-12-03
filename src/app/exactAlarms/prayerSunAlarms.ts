import type { SunlightSessionId } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { resolveSuhoorStartMin } from '../../engines/rhythm/timelineIntervals';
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

  /** Queues the next occurrence of a daily minute; `isMutedByQuietModeAt` only, so bedtime is not self-silenced. */
  const pushNext = (prefix: string, min: number, title: string, body: string) => {
    const todayMs = msForMinuteToday(min);
    const passed = todayMs <= nowMs + 1_000;
    const triggerAtMs = passed ? msForMinuteToday(min + 1440) : todayMs;
    if (triggerAtMs <= nowMs + 1_000 || isMutedByQuietModeAt(triggerAtMs)) return;
    const iso = passed ? addDaysIso(input.todayCairoIso, 1) : input.todayCairoIso;
    alarms.push({ id: `${prefix}_${iso}`, kind: 'event', title, body, triggerAtMs, snoozeMinutes });
  };

  if (wakeEnabled) {
    pushNext(
      'wake',
      wakeMin,
      isCombinedSuhoor ? '⏰ منبه الاستيقاظ والسحور' : '⏰ منبه الاستيقاظ',
      isCombinedSuhoor
        ? `حان وقت الاستيقاظ والسحور قبل الفجر (${formatMinutes12h(wakeMin, 'ar')})`
        : `حان وقت الاستيقاظ لبداية يومك (${formatMinutes12h(wakeMin, 'ar')})`
    );
  }
  const bedMin = input.dailyRhythmPlan.bedtimeMin;
  pushNext('sleep', bedMin, '😴 حان وقت النوم', `موعد النوم الليلي (${formatMinutes12h(bedMin, 'ar')})`);

  // Suhoor never rolls over: tomorrow may not be a fasting day.
  if (suhoorMin !== null && !isCombinedSuhoor) {
    const triggerAtMs = msForMinuteToday(suhoorMin);
    if (triggerAtMs > nowMs + 1_000 && !isMutedByQuietModeAt(triggerAtMs)) {
      alarms.push({
        id: `suhoor_${input.todayCairoIso}`,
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
