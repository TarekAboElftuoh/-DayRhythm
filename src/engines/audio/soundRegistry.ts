/**
 * Sound Family registry: maps task kinds, emojis and capsule sound keys to a
 * single synth "family". Pure module (no audio imports) so it is safe anywhere.
 */

export const SOUND_FAMILIES = [
  'prayer',
  'water',
  'medication',
  'sleep',
  'wake',
  'sunrise',
  'noon_sun',
  'sunset',
  'sunlight_end',
  'movement',
  'habit_done',
  'focus',
  'pomodoro',
  'meal',
  'meeting',
  'charge',
  'urgent',
  'snooze',
  'general',
] as const;

export type SoundFamily = (typeof SOUND_FAMILIES)[number];

/** The nine approved clips. Every family's dr_<family>.wav is a byte copy of dr_<palette>.wav. */
export const SOUND_PALETTE: Readonly<Record<SoundFamily, SoundFamily>> = {
  prayer: 'prayer',
  water: 'water',
  medication: 'medication',
  sleep: 'sleep',
  wake: 'wake',
  sunrise: 'wake',
  noon_sun: 'general',
  sunset: 'sleep',
  sunlight_end: 'habit_done',
  movement: 'general',
  habit_done: 'habit_done',
  focus: 'focus',
  pomodoro: 'focus',
  meal: 'sleep',
  meeting: 'urgent',
  charge: 'habit_done',
  urgent: 'urgent',
  snooze: 'sleep',
  general: 'general',
};

export function isSoundFamily(value: unknown): value is SoundFamily {
  return typeof value === 'string' && (SOUND_FAMILIES as readonly string[]).includes(value);
}

/** Strips variation selectors so `☀️` and `☀` compare equal. */
function normalizeEmoji(raw: string): string {
  return raw.replace(/️/g, '').trim();
}

const FAMILY_EMOJIS: Record<SoundFamily, readonly string[]> = {
  prayer: ['🕌', '🤲', '📿', '🕋', '🌙'],
  water: ['💧', '🚰', '🥤', '💦'],
  medication: ['💊', '💉', '🩹'],
  sleep: ['😴', '🛌', '💤'],
  wake: ['⏰', '🥱'],
  sunrise: ['🌅', '🌄'],
  noon_sun: ['☀️', '🌞', '🌤️'],
  sunset: ['🌇', '🌆'],
  sunlight_end: [],
  movement: ['🚶', '🏃', '🧘', '💪', '🤸', '🔥', '🦵', '🧗'],
  habit_done: ['🎮', '🌱'],
  focus: ['📖', '📜', '📚', '🎯', '🧠', '💻', '🚀', '🗣️', '📈'],
  pomodoro: ['🍅', '⏱️', '⏲️'],
  meal: ['🍽️', '🥗', '🍲', '🥣', '🍳'],
  meeting: ['☕', '👋', '🧭', '📅', '📆', '🤝', '👥', '📞'],
  charge: ['🔋', '🔌', '⚡'],
  urgent: [],
  snooze: [],
  general: [],
};

/** Inverted from FAMILY_EMOJIS so each emoji is declared exactly once. */
export const EMOJI_TO_SOUND_FAMILY: Readonly<Record<string, SoundFamily>> = (() => {
  const map: Record<string, SoundFamily> = {};
  for (const family of SOUND_FAMILIES) {
    for (const emoji of FAMILY_EMOJIS[family]) {
      map[normalizeEmoji(emoji)] = family;
    }
  }
  return map;
})();

/**
 * Legacy TaskSoundCategory -> family. `general` is intentionally absent so
 * that it falls through to the emoji lookup.
 */
const KIND_TO_SOUND_FAMILY: Readonly<Record<string, SoundFamily>> = {
  prayer: 'prayer',
  water: 'water',
  medication: 'medication',
  pomodoro: 'pomodoro',
  focus_work: 'focus',
  walk_health: 'movement',
  sleep_suhoor: 'sleep',
  meeting_event: 'meeting',
  habit: 'habit_done',
};

export interface SoundFamilyInput {
  kind?: string | null;
  emoji?: string | null;
  soundKey?: string | null;
}

/**
 * Priority: explicit soundKey (if a valid family) -> kind -> emoji -> 'general'.
 * Note: soundKey 'none' / 'default' are not families and fall through.
 */
export function resolveSoundFamily(input: SoundFamilyInput): SoundFamily {
  if (isSoundFamily(input.soundKey)) return input.soundKey;

  const fromKind: SoundFamily | undefined = input.kind ? KIND_TO_SOUND_FAMILY[input.kind] : undefined;
  if (fromKind) return fromKind;

  if (input.emoji) {
    const fromEmoji: SoundFamily | undefined = EMOJI_TO_SOUND_FAMILY[normalizeEmoji(input.emoji)];
    if (fromEmoji) return fromEmoji;
  }

  return 'general';
}
