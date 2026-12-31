import { DEFAULT_SUNLIGHT_SETTINGS, type SunlightSessionId, type SunlightSettings } from '../../types/dayrhythm';

export const SUNLIGHT_SETTINGS_STORAGE_KEY = 'dayrhythm_sunlight_settings_v1';

/** Shortest useful and longest safe minutes per session, as the engine uses them. */
export const SUN_SESSION_MIN_MINUTES = 5;
export const SUN_SESSION_MAX_MINUTES: Record<SunlightSessionId, number> = { morning: 20, noon: 30, evening: 25 };
export const clampSunMinutes = (id: SunlightSessionId, minutes: number): number =>
  Math.min(SUN_SESSION_MAX_MINUTES[id], Math.max(SUN_SESSION_MIN_MINUTES, Math.round(minutes)));

export function sanitizeSunlightSettings(raw: unknown): SunlightSettings {
  if (!raw || typeof raw !== 'object') return DEFAULT_SUNLIGHT_SETTINGS;
  const obj = raw as Record<string, unknown>;
  const skinTone =
    obj.skinTone === 'fair' || obj.skinTone === 'wheat' || obj.skinTone === 'dark'
      ? obj.skinTone
      : DEFAULT_SUNLIGHT_SETTINGS.skinTone;
  const exposureMode =
    obj.exposureMode === 'auto' || obj.exposureMode === 'face_hands' || obj.exposureMode === 'arms_light'
      ? obj.exposureMode
      : DEFAULT_SUNLIGHT_SETTINGS.exposureMode;
  const rawSessions =
    obj.sessions && typeof obj.sessions === 'object' ? (obj.sessions as Record<string, unknown>) : {};
  const sanitizeSession = (id: SunlightSessionId) => {
    const def = DEFAULT_SUNLIGHT_SETTINGS.sessions[id];
    const s =
      rawSessions[id] && typeof rawSessions[id] === 'object'
        ? (rawSessions[id] as Record<string, unknown>)
        : {};
    return {
      enabled: typeof s.enabled === 'boolean' ? s.enabled : def.enabled,
      autoDuration: typeof s.autoDuration === 'boolean' ? s.autoDuration : def.autoDuration,
      customMinutes:
        typeof s.customMinutes === 'number' && Number.isFinite(s.customMinutes)
          ? clampSunMinutes(id, s.customMinutes)
          : def.customMinutes,
      labelAr: typeof s.labelAr === 'string' && s.labelAr.trim() ? s.labelAr : def.labelAr,
      emoji: typeof s.emoji === 'string' && s.emoji.trim() ? s.emoji : def.emoji,
      descAr: typeof s.descAr === 'string' && s.descAr.trim() ? s.descAr : def.descAr,
    };
  };
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_SUNLIGHT_SETTINGS.enabled,
    leadMinutes:
      typeof obj.leadMinutes === 'number' && Number.isFinite(obj.leadMinutes)
        ? Math.max(0, Math.min(15, Math.round(obj.leadMinutes)))
        : DEFAULT_SUNLIGHT_SETTINGS.leadMinutes,
    skinTone,
    exposureMode,
    sessions: {
      morning: sanitizeSession('morning'),
      noon: sanitizeSession('noon'),
      evening: sanitizeSession('evening'),
    },
  };
}
