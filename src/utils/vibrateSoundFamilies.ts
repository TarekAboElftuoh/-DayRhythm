import { isSoundFamily } from '../engines/audio/soundRegistry';
import {
  DEFAULT_VIBRATE_SOUND_FAMILIES,
  type AlarmFamily,
} from '../services/nativeBridgeTypes';

export function isAlarmFamily(value: unknown): value is AlarmFamily {
  return value === 'fajr' || isSoundFamily(value);
}

/**
 * Sanitizes `LifeProfile.vibrateSoundFamilies`.
 * Preserves an explicit empty array (vibrate silences everything); defaults only when missing.
 */
export function sanitizeVibrateSoundFamilies(raw: unknown): AlarmFamily[] {
  if (!Array.isArray(raw)) return [...DEFAULT_VIBRATE_SOUND_FAMILIES];
  const seen = new Set<AlarmFamily>();
  for (const entry of raw) {
    if (isAlarmFamily(entry)) seen.add(entry);
  }
  return Array.from(seen);
}

export const VIBRATE_FAMILY_CHIPS: readonly { id: AlarmFamily; labelAr: string }[] = [
  { id: 'wake', labelAr: 'الاستيقاظ' },
  { id: 'fajr', labelAr: 'الفجر' },
  { id: 'prayer', labelAr: 'الصلوات' },
  { id: 'medication', labelAr: 'الأدوية' },
  { id: 'water', labelAr: 'الماء' },
  { id: 'sleep', labelAr: 'النوم' },
  { id: 'pomodoro', labelAr: 'التركيز' },
  { id: 'meeting', labelAr: 'المواعيد' },
  { id: 'charge', labelAr: 'الشحن' },
  { id: 'urgent', labelAr: 'العاجل' },
  { id: 'general', labelAr: 'أخرى' },
];
