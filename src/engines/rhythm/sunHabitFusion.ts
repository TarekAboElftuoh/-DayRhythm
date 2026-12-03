import type {
  DailyRhythmPlan,
  DynamicHabit,
  LifeProfile,
  PrayerTimeItem,
  SunlightSessionId,
} from '../../types/dayrhythm';
import type { ComputedSunlightSession } from '../sunlightEngine';
import type { SoundFamily } from '../audio/soundRegistry';
import { resolveEmojiAccentColor } from '../../utils/emojiAccentColor';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { isHabitCadenceDue, resolveHabitAlarmMin } from './habitSchedule';
import { buildFallbackFusedDescription, isSunAnchor, SUN_ANCHOR_SESSION } from './sunAnchors';

/** Alert payload carried by a fused habit + sun-session alert (web card, native Windows, snooze). */
export interface SunHabitFusionPayload {
  habitId: string;
  secondaryEmoji: string;
  primaryColorHex: string;
  secondaryColorHex: string;
  fusedDescriptionAr: string;
  soundFamily: SoundFamily;
}

export interface SunHabitFusion extends SunHabitFusionPayload {
  sessionId: SunlightSessionId;
  habitEmoji: string;
  habitTitle: string;
  sessionLabelAr: string;
  /** The session's own "start" alert minute, which the fused alert replaces. */
  sessionStartMinutes: number;
  /** Minute of day the single fused alert fires (the habit's resolved alarm = sun start for morning/evening). */
  triggerMin: number;
}

export interface ResolveSunHabitFusionsInput {
  habits: ReadonlyArray<DynamicHabit>;
  todayIso: string;
  todayWeekday: number;
  isFastingToday: boolean;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile?: LifeProfile;
  sunEnabled: boolean;
  sunSessions: ReadonlyArray<ComputedSunlightSession>;
  lowEnergyActive: boolean;
  /** Sunlight alerts deferred by an active travel plan. */
  sunlightDeferredByTravel: boolean;
}

const SESSION_FAMILY: Record<SunlightSessionId, SoundFamily> = {
  morning: 'sunrise',
  noon: 'noon_sun',
  evening: 'sunset',
};

/**
 * Pairs today's active, due, uncompleted sun-anchored habits with their sun session so ONE fused alert
 * replaces the habit alert + the session "start" alert. Pure: no fusion when the sun feature is off,
 * the session is disabled / cloud-blocked, sunlight is deferred for travel, or low-energy mode is on
 * (both then fire separately). One habit per session fuses; extra habits keep their own alert.
 */
export function resolveSunHabitFusions(input: ResolveSunHabitFusionsInput): SunHabitFusion[] {
  if (!input.sunEnabled || input.lowEnergyActive || input.sunlightDeferredByTravel) return [];
  const out: SunHabitFusion[] = [];
  const taken = new Set<SunlightSessionId>();

  for (const habit of input.habits) {
    if (habit.status !== 'active' || habit.completedDates.includes(input.todayIso)) continue;
    if (habit.skipOnFasting && input.isFastingToday) continue;
    if (!isHabitCadenceDue(habit, input.todayIso, input.todayWeekday)) continue;

    const ov = habit.dailyOverrides?.[input.todayIso];
    const anchor = ov?.anchor ?? habit.anchor;
    // "Sunrise light" is the same moment as the morning sun session: one card, at the session start.
    const isSunriseLight = anchor === 'sunrise-light';
    const sunAnchor = isSunriseLight ? 'sun-morning' : anchor;
    // A fixed clock time / dragged slot / before-after magnet is not "the sun moment": keep it a plain habit alert.
    if (!isSunAnchor(sunAnchor) || habit.fixedTime24 || habit.magnet || typeof ov?.startMin === 'number' || ov?.unplaced) continue;

    const sessionId = SUN_ANCHOR_SESSION[sunAnchor];
    if (taken.has(sessionId)) continue;
    const session = input.sunSessions.find((s) => s.id === sessionId);
    if (!session || !session.enabled || session.isCloudBlocked) continue;

    const triggerMin = isSunriseLight
      ? session.startMinutes
      : resolveHabitAlarmMin(habit, input.todayIso, input.prayers, input.plan, input.profile, input.sunSessions);
    if (triggerMin === null) continue;

    const { emoji: habitEmoji, cleanTitle } = splitLeadingEmoji(habit.title);
    const habitTitle = cleanTitle || habit.title;
    taken.add(sessionId);
    out.push({
      habitId: habit.id,
      sessionId,
      habitEmoji,
      habitTitle,
      sessionLabelAr: session.labelAr,
      sessionStartMinutes: session.startMinutes,
      triggerMin,
      secondaryEmoji: session.emoji,
      primaryColorHex: resolveEmojiAccentColor(habitEmoji),
      secondaryColorHex: resolveEmojiAccentColor(session.emoji),
      fusedDescriptionAr: habit.fusedDescriptionAr?.trim() || buildFallbackFusedDescription(habitTitle, sunAnchor),
      soundFamily: SESSION_FAMILY[sessionId],
    });
  }
  return out;
}

/** Fields that travel on the alert item / native payload (drops the scheduling-only fields). */
export function toFusionPayload(f: SunHabitFusion): SunHabitFusionPayload {
  return {
    habitId: f.habitId,
    secondaryEmoji: f.secondaryEmoji,
    primaryColorHex: f.primaryColorHex,
    secondaryColorHex: f.secondaryColorHex,
    fusedDescriptionAr: f.fusedDescriptionAr,
    soundFamily: f.soundFamily,
  };
}
