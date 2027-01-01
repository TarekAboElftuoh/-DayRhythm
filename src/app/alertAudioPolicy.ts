import type { LifeProfile, QuietModeType, SoundRepeatSetting, TaskSoundCategory } from '../types/dayrhythm';
import { DEFAULT_SOUND_REPEATS } from '../engines/audioEngine';
import { SUN_SESSION_FAMILY } from '../engines/audio/soundRegistry';
import { classifyAlertRole, policySilences, policyVibratesOnly, silenceStateOf, type SanctuaryLike } from './silencePolicy';

/** Pure sound/category policy for task alerts: repeat count, default source label, snooze length. */

const SUN_FAMILIES = new Set<string>([...Object.values(SUN_SESSION_FAMILY), 'sunlight_end']);

export interface SunlightAlertTraits {
  category?: TaskSoundCategory;
  occurrenceKey?: string;
  soundFamily?: string;
}

/** Sunlight cards ring once and never auto-repeat. ReminderAlarmReceiver mirrors this. */
export function isSunlightAlert(a: SunlightAlertTraits): boolean {
  if (a.occurrenceKey?.startsWith('sunlight_')) return true;
  // Relayed / snoozed sun cards only carry the family; a plain habit with a sun emoji keeps its own settings.
  return a.category !== 'walk_health' && SUN_FAMILIES.has(a.soundFamily ?? '');
}

/** Wake-up and Suhoor cards: they ring by the "نوم وسحور واستيقاظ" setting whatever their category. A nap does not. */
const ringsAsWake = (a: { occurrenceKey?: string; blockId?: string }, category: TaskSoundCategory): boolean =>
  classifyAlertRole(a.occurrenceKey ?? a.blockId, category) === 'wake';

/**
 * Android counts rings per alarm kind, and 'event' belongs to meetings. It treats 'calendar' exactly like 'event'
 * (same card, and both keep their moment when the phone changes zone), so wake-up and Suhoor use it for their own count.
 */
export const WAKE_NATIVE_KIND = 'calendar';

/** Kind a card is shown and counted under on Android. */
export const nativeRingKind = (a: { category: TaskSoundCategory; occurrenceKey?: string; blockId?: string }): string =>
  ringsAsWake(a, a.category) ? WAKE_NATIVE_KIND : a.category;

/** Repeat setting for a category, falling back to the built-in default. Sunlight alerts always ring once. */
export function resolveAlertRepeatCount(
  lifeProfile: LifeProfile,
  category: TaskSoundCategory,
  alert?: SunlightAlertTraits
): SoundRepeatSetting {
  if (alert && isSunlightAlert({ ...alert, category })) return 1;
  const setting = alert && ringsAsWake(alert, category) ? 'sleep_suhoor' : category;
  return (lifeProfile.soundRepeats ?? DEFAULT_SOUND_REPEATS)[setting] ?? DEFAULT_SOUND_REPEATS[setting] ?? 1;
}

/** Scheduled native alarms use their own kind names; each follows a task sound category. */
const NATIVE_KIND_ALIASES: Record<string, TaskSoundCategory> = {
  event: 'meeting_event', task: 'general', habit: 'general', [WAKE_NATIVE_KIND]: 'sleep_suhoor',
};

/** [native kind, ring count] pairs for DayRhythmNative.setRingPrefs (0 = continuous). */
export function nativeRingPrefs(soundRepeats: LifeProfile['soundRepeats']): [string, number][] {
  const repeats = { ...DEFAULT_SOUND_REPEATS, ...soundRepeats };
  const kinds: [string, TaskSoundCategory][] = [
    ...(Object.keys(DEFAULT_SOUND_REPEATS) as TaskSoundCategory[]).map((c): [string, TaskSoundCategory] => [c, c]),
    ...Object.entries(NATIVE_KIND_ALIASES),
  ];
  return kinds.map(([kind, category]) => {
    const rep = repeats[category];
    return [kind, rep === 'continuous' ? 0 : Number(rep) || 1];
  });
}

/** Visible source label used when the caller does not provide one. */
export function resolveDefaultAlertSourceLabel(category: TaskSoundCategory): string {
  return category === 'water' ? 'ترطيب يومي' : category === 'medication' ? 'موعد العلاج' : 'تقويم ومهام اليوم';
}

/** 'ring' = exempt from quiet rules (adhan override, manual test); 'vibrate' = never play sound. */
export type SoundRule = 'ring' | 'vibrate';

export function quietSoundRule(quietMode: QuietModeType): SoundRule | undefined {
  return quietMode === 'vibrate_only' ? 'vibrate' : undefined;
}

/** The adhan follows its own switch in every quiet mode: on = it rings, off = it is only shown (and vibrates). */
export function adhanSoundRule(quietMode: QuietModeType, rings: boolean | undefined): SoundRule | undefined {
  if (rings !== false) return rings ? 'ring' : quietSoundRule(quietMode);
  return quietMode === 'normal' ? undefined : 'vibrate';
}

/** Applied when a card reaches the screen (including queued ones): silence policy, then vibrate-only meeting mode. */
export function isAlertSoundMuted(
  alert: { category: TaskSoundCategory; soundRule?: SoundRule; occurrenceKey?: string; blockId?: string },
  sanctuary: SanctuaryLike
): boolean {
  if (alert.soundRule) return alert.soundRule === 'vibrate';
  const state = silenceStateOf(sanctuary);
  const role = classifyAlertRole(alert.occurrenceKey ?? alert.blockId, alert.category);
  // Focus completion still sounds during sleep hours: the user is awake and working.
  const vibrates = alert.category !== 'pomodoro' && policyVibratesOnly(role, state);
  return vibrates || policySilences(role, state) || state.meeting === 'vibrate';
}

/** Unanswered in-app card. Android native runs its own auto-snooze; like it, skip water, charge and bedtime cards. */
export function shouldAutoSnooze(
  alert: { id: string; category: TaskSoundCategory; createdAtMs: number; durationMs: number; isTest?: boolean; occurrenceKey?: string; blockId?: string },
  nowMs: number,
  isAndroidNative: boolean
): boolean {
  if (isAndroidNative || alert.isTest || alert.category === 'water' || alert.id.startsWith('charge_')) return false;
  // Bedtime would otherwise repeat all night: nobody is awake to answer it.
  if (classifyAlertRole(alert.occurrenceKey ?? alert.blockId, alert.category) === 'bedtime') return false;
  return nowMs - alert.createdAtMs >= alert.durationMs;
}

/** Clamped snooze length in minutes (1–60), using the user's default when none is given. */
export function resolveSnoozeMinutes(minutes: number | undefined, defaultSnoozeMinutes: number | undefined): number {
  const configuredDefault = defaultSnoozeMinutes === 10 || defaultSnoozeMinutes === 15 ? defaultSnoozeMinutes : 5;
  return Math.max(1, Math.min(60, Math.round(minutes ?? configuredDefault)));
}
