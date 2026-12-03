import { formatMinutes12h } from '../../engines/prayerEngine';
import { resolveSuhoorStartMin } from '../../engines/rhythm/timelineIntervals';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import { quietSoundRule } from '../alertAudioPolicy';
import type { PrayerTimeEntry } from '../buildExactAlarms';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './types';

/** Checks obligatory prayer anchor alerts (with adhan lead/override support). */
export function checkPrayerReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  if (!p.includePrayerAnchors) return;
  const isFullMute = p.quietMode === 'silent_all' || p.quietMode === 'mute_audio';
  const allowPrayerRing = !isFullMute || Boolean(p.adhanOverrideSilent);
  const leadMin = p.adhanLeadMinutes ?? 0;

  p.prayers.forEach((pr) => {
    if (!pr.isObligatory) return;
    const triggerMin = pr.alarmMinutes;
    const occurrenceKey = buildOccurrenceKey(`prayer_${pr.id}`, ctx.todayIso, triggerMin);
    const key = `${ctx.todayIso}:prayer:${pr.id}:${triggerMin}`;
    if (p.firedReminderKeysRef.current.has(key)) return;
    if (!ctx.canFireScheduled(occurrenceKey, triggerMin, 4)) return;
    if (!allowPrayerRing) return;
    const fired = p.triggerTaskAlert(pr.emojiPair, 'prayer', {
      bypassSanctuary: true,
      privacyEmoji: pr.emojiPair,
      displayTitle:
        leadMin > 0
          ? `متبقي ${leadMin} د على أذان ${pr.nameAr}`
          : `حان الآن موعد أذان ${pr.nameAr}`,
      sourceLabel: 'مواقيت الصلاة',
      description: `وقت أذان ${pr.nameAr} (${formatMinutes12h(pr.adhanMinutes, 'ar')})`,
      blockId: `prayer_${pr.id}`,
      occurrenceKey,
      soundRule: p.adhanOverrideSilent ? 'ring' : quietSoundRule(p.quietMode),
    });
    if (fired !== false) p.firedReminderKeysRef.current.add(key);
  });
}

/** Checks web/desktop wake-up (and combined suhoor) alarm at dayStartMin. */
export function checkWakeReminder(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const isFullMuteWake = p.quietMode === 'silent_all' || p.quietMode === 'mute_audio';
  if (!p.lifeProfile || p.lifeProfile.enableWakeAlarm === false || isFullMuteWake) return;

  const wakeMin = p.dailyRhythmPlan.dayStartMin;
  const occurrenceKeyWake = buildOccurrenceKey('wake', ctx.todayIso, wakeMin);
  const keyWake = `${ctx.todayIso}:wake:${wakeMin}`;
  if (!p.firedReminderKeysRef.current.has(keyWake) && ctx.canFireScheduled(occurrenceKeyWake, wakeMin, 4)) {
    const fajrMin = p.prayers.find((x) => x.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
    const suhoor =
      Boolean(p.dailyRhythmPlan.isFastingToday) &&
      resolveSuhoorStartMin(p.dailyRhythmPlan, p.lifeProfile, fajrMin) === wakeMin;
    const firedWake = p.triggerTaskAlert('⏰', 'general', {
      bypassSanctuary: true,
      privacyEmoji: '⏰',
      displayTitle: suhoor ? 'منبه الاستيقاظ والسحور' : 'منبه الاستيقاظ',
      sourceLabel: 'منبه الاستيقاظ',
      description: suhoor
        ? `حان وقت الاستيقاظ والسحور قبل الفجر (${formatMinutes12h(wakeMin, 'ar')})`
        : `حان وقت الاستيقاظ لبداية يومك (${formatMinutes12h(wakeMin, 'ar')})`,
      blockId: 'wake_alarm',
      soundRule: quietSoundRule(p.quietMode),
      occurrenceKey: occurrenceKeyWake,
    });
    if (firedWake !== false) p.firedReminderKeysRef.current.add(keyWake);
  }
}

/** Checks red-sun golden hour and sunset solar alerts anchored to Maghrib. */
export function checkSolarReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  if (!p.includePrayerAnchors || p.lowEnergyActive) return;
  const maghribItem = p.prayers.find((x) => x.id === 'maghrib');
  if (!maghribItem) return;

  const redSunMin = (maghribItem as PrayerTimeEntry & { redSunMinutes?: number }).redSunMinutes;
  if (typeof redSunMin === 'number') {
    const occurrenceKeyRed = buildOccurrenceKey('redSun', ctx.todayIso, redSunMin);
    const keyRed = `${ctx.todayIso}:redSun:${redSunMin}`;
    if (!p.firedReminderKeysRef.current.has(keyRed) && ctx.canFireScheduled(occurrenceKeyRed, redSunMin, 4)) {
      const firedRed = p.triggerTaskAlert('🌇 ☀️', 'general', {
        privacyEmoji: '🌇', displayTitle: 'الشمس الحمراء · الساعة الذهبية', sourceLabel: 'مواقيت شمسية',
        description: `الشمس الحمراء · بداية الساعة الذهبية المسائية (${formatMinutes12h(redSunMin, 'ar')}) — الغروب بعد ~6 دقائق`,
        occurrenceKey: occurrenceKeyRed,
      });
      if (firedRed !== false) p.firedReminderKeysRef.current.add(keyRed);
    }
  }

  const occurrenceKeyMag = buildOccurrenceKey('maghrib_solar', ctx.todayIso, maghribItem.adhanMinutes);
  const keyMag = `${ctx.todayIso}:maghrib_solar:${maghribItem.adhanMinutes}`;
  if (!p.firedReminderKeysRef.current.has(keyMag) && ctx.canFireScheduled(occurrenceKeyMag, maghribItem.adhanMinutes, 4)) {
    const firedMag = p.triggerTaskAlert('🌆', 'general', {
      privacyEmoji: '🌆', displayTitle: 'غروب الشمس', sourceLabel: 'مواقيت شمسية',
      description: `غروب الشمس (${formatMinutes12h(maghribItem.adhanMinutes, 'ar')}) — وقت المغرب`,
      occurrenceKey: occurrenceKeyMag,
    });
    if (firedMag !== false) p.firedReminderKeysRef.current.add(keyMag);
  }
}
