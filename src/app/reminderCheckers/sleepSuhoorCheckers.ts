import { formatMinutes12h } from '../../engines/prayerEngine';
import { resolveSuhoorStartMin } from '../../engines/rhythm/timelineIntervals';
import { wrap1440 } from '../../engines/rhythm/constants';
import { bedtimesFrom, daytimeCoreOf } from '../../engines/rhythm/sleepHabitWindow';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import { quietSoundRule } from '../alertAudioPolicy';
import { SUHOOR_EMOJI, SUHOOR_TITLE_AR } from '../exactAlarms/alarmLabels';
import type { SoundFamily } from '../../engines/audio/soundRegistry';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './types';

interface NightAlert {
  id: 'sleep' | 'suhoor' | 'sleep_nap_wake' | 'wake_core';
  category: 'sleep_suhoor' | 'general';
  min: number;
  emoji: string;
  title: string;
  source: string;
  description: string;
  soundFamily?: SoundFamily;
}

/** Fires one live card + sound. Bypasses the sleep sanctuary (it starts on this very minute); the silence policy still applies. */
function fireNightAlert(p: UseRemindersEffectParams, ctx: ReminderCheckCtx, a: NightAlert): void {
  const occurrenceKey = buildOccurrenceKey(a.id, ctx.todayIso, a.min);
  const key = `${ctx.todayIso}:${a.id}:${a.min}`;
  if (p.firedReminderKeysRef.current.has(key) || !ctx.canFireScheduled(occurrenceKey, a.min, 4)) return;
  const fired = p.triggerTaskAlert(a.emoji, a.category, {
    bypassSanctuary: p.activeSanctuary.type === 'sleep',
    privacyEmoji: a.emoji,
    displayTitle: a.title,
    sourceLabel: a.source,
    description: a.description,
    blockId: `${a.id}_alarm`,
    occurrenceKey,
    soundRule: quietSoundRule(p.quietMode),
    soundFamily: a.soundFamily,
  });
  if (fired !== false) p.firedReminderKeysRef.current.add(key);
}

/** Bedtime reminder at the night-sleep start: last night's when it falls after midnight, and tonight's. */
export function checkSleepReminder(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  for (const min of bedtimesFrom(p.dailyRhythmPlan)) {
    if (min >= 1440) continue;
    fireNightAlert(p, ctx, {
      id: 'sleep',
      category: 'sleep_suhoor',
      min,
      emoji: '😴',
      title: 'حان وقت النوم',
      source: 'منبه النوم',
      description: `موعد النوم الليلي (${formatMinutes12h(min, 'ar')})`,
    });
  }
}

/** Post-Dhuhr nap wake-up (same occurrence as the native sleep_nap_wake alarm). */
export function checkNapReminder(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const { qailulahStartMin, qailulahDurationMin } = p.dailyRhythmPlan;
  if (qailulahStartMin == null || !(qailulahDurationMin > 0)) return;
  const min = wrap1440(qailulahStartMin + qailulahDurationMin);
  fireNightAlert(p, ctx, {
    id: 'sleep_nap_wake',
    category: 'general',
    min,
    emoji: '🔋',
    title: 'نهاية القيلولة',
    source: 'منبه القيلولة',
    description: `انتهاء قيلولة الظهر (${qailulahDurationMin} د · ${formatMinutes12h(min, 'ar')})`,
  });
}

/** Wake-up from the daytime core sleep after a night shift (same occurrence as the native wake_core alarm). */
export function checkCoreWakeReminder(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const core = daytimeCoreOf(p.dailyRhythmPlan);
  if (!core || p.lifeProfile?.enableWakeAlarm === false) return;
  fireNightAlert(p, ctx, {
    id: 'wake_core',
    category: 'general',
    soundFamily: 'wake',
    min: core[1],
    emoji: '⏰',
    title: 'منبه الاستيقاظ',
    source: 'منبه الاستيقاظ',
    description: `انتهى نومك الأساسي النهاري (${formatMinutes12h(core[1], 'ar')})`,
  });
}

/** Suhoor-start alert on fasting days; skipped when the combined wake alarm already rings on that minute. */
export function checkSuhoorReminder(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  if (!p.lifeProfile || !p.dailyRhythmPlan.isFastingToday) return;
  const fajrMin = p.prayers.find((x) => x.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const min = resolveSuhoorStartMin(p.dailyRhythmPlan, p.lifeProfile, fajrMin);
  if (min >= fajrMin) return;
  if (p.lifeProfile.enableWakeAlarm !== false && min === p.dailyRhythmPlan.dayStartMin) return;
  fireNightAlert(p, ctx, {
    id: 'suhoor',
    category: 'general',
    soundFamily: 'wake', // same clip as the native suhoor_ alarm
    min,
    emoji: SUHOOR_EMOJI,
    title: SUHOOR_TITLE_AR,
    source: SUHOOR_TITLE_AR,
    description: `بدأ وقت السحور قبل الفجر (${formatMinutes12h(min, 'ar')})`,
  });
}
