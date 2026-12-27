/** Sunlight settings: synced to the account, with a local copy. Newest edit wins. */
import type { SunlightSettings } from '../../types/dayrhythm';
import { sanitizeSunlightSettings, SUNLIGHT_SETTINGS_STORAGE_KEY } from './sunlightSettings';

export const SUNLIGHT_UPDATED_AT_KEY = 'dayrhythm_sunlight_updated_at_v1';
export const SUNLIGHT_REMOTE_EVENT = 'dayrhythm:sunlight-remote';

export function readStoredSunlight(): { settings: SunlightSettings; updatedAt: number } | null {
  try {
    const saved = localStorage.getItem(SUNLIGHT_SETTINGS_STORAGE_KEY);
    if (!saved) return null;
    return {
      settings: sanitizeSunlightSettings(JSON.parse(saved)),
      updatedAt: Number(localStorage.getItem(SUNLIGHT_UPDATED_AT_KEY)) || 0,
    };
  } catch {
    return null;
  }
}

export function writeStoredSunlight(settings: SunlightSettings, updatedAt: number): void {
  try {
    localStorage.setItem(SUNLIGHT_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    localStorage.setItem(SUNLIGHT_UPDATED_AT_KEY, String(updatedAt));
  } catch { /* ignore */ }
}

export function adoptRemoteSunlight(raw: unknown, updatedAt: number | undefined): boolean {
  if (!raw || !updatedAt || updatedAt <= (readStoredSunlight()?.updatedAt ?? 0)) return false;
  writeStoredSunlight(sanitizeSunlightSettings(raw), updatedAt);
  window.dispatchEvent(new CustomEvent(SUNLIGHT_REMOTE_EVENT));
  return true;
}
