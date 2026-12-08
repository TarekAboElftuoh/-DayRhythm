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

export type SoundAsset =
  | 'water' | 'habit_done' | 'medication' | 'prayer' | 'sunlight'
  | 'wake' | 'urgent' | 'sleep' | 'focus';

/** Canonical clip per family. The old sunlight clip shipped as dr_general.wav. */
export const SOUND_PALETTE: Readonly<Record<SoundFamily, SoundAsset>> = {
  prayer: 'prayer',
  water: 'water',
  medication: 'medication',
  sleep: 'sleep',
  wake: 'wake',
  sunrise: 'prayer',
  noon_sun: 'sunlight',
  sunset: 'prayer',
  sunlight_end: 'habit_done',
  movement: 'wake',
  habit_done: 'habit_done',
  focus: 'focus',
  pomodoro: 'focus',
  meal: 'sleep',
  meeting: 'urgent',
  charge: 'habit_done',
  urgent: 'urgent',
  snooze: 'sleep',
  general: 'sunlight',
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

export const SUN_SESSION_FAMILY = { morning: 'sunrise', noon: 'noon_sun', evening: 'sunset' } as const;

/** A habit sounds like its emoji; movement only when the emoji/title says so. */
export function resolveHabitSoundFamily(emoji: string, title = ''): SoundFamily {
  const fromEmoji: SoundFamily | undefined = EMOJI_TO_SOUND_FAMILY[normalizeEmoji(emoji)];
  if (fromEmoji) return fromEmoji;
  return /مشي|رياضة|تمرين|جيم|walk|run|workout|gym/i.test(title) ? 'movement' : 'habit_done';
}

/** Family implied by the shared occurrenceKey (local and synced alerts); undefined = resolve by kind/emoji. */
export function resolveKeyedSoundFamily(key: string | undefined, emoji: string, title = ''): SoundFamily | undefined {
  if (!key) return undefined;
  if (key.startsWith('habit_')) return resolveHabitSoundFamily(emoji, title);
  if (key.startsWith('sunlight_end_')) return 'sunlight_end';
  if (key.startsWith('sleep_nap_wake_')) return 'wake';
  const session = /^sunlight_(?:lead|start)_(morning|noon|evening)_/.exec(key)?.[1] as keyof typeof SUN_SESSION_FAMILY | undefined;
  return session ? SUN_SESSION_FAMILY[session] : undefined;
}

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
