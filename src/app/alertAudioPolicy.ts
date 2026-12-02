import type { LifeProfile, SoundRepeatSetting, TaskSoundCategory } from '../types/dayrhythm';
import { DEFAULT_SOUND_REPEATS } from '../engines/audioEngine';

/** Pure sound/category policy for task alerts: repeat count, default source label, snooze length. */

/** Repeat setting for a category, falling back to the built-in default. */
export function resolveAlertRepeatCount(lifeProfile: LifeProfile, category: TaskSoundCategory): SoundRepeatSetting {
  return (lifeProfile.soundRepeats ?? DEFAULT_SOUND_REPEATS)[category] ?? DEFAULT_SOUND_REPEATS[category] ?? 1;
}

/** Scheduled native alarms use their own kind names; each follows a task sound category. */
const NATIVE_KIND_ALIASES: Record<string, TaskSoundCategory> = { event: 'meeting_event', task: 'general', habit: 'general' };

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

/** Clamped snooze length in minutes (1–60), using the user's default when none is given. */
export function resolveSnoozeMinutes(minutes: number | undefined, defaultSnoozeMinutes: number | undefined): number {
  const configuredDefault = defaultSnoozeMinutes === 10 || defaultSnoozeMinutes === 15 ? defaultSnoozeMinutes : 5;
  return Math.max(1, Math.min(60, Math.round(minutes ?? configuredDefault)));
}
