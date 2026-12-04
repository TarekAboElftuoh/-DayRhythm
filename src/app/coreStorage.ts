import { STORAGE_KEY } from '../utils/appHelpers/storage';
import { migrateAppState } from '../utils/schemaMigration';

export const SURFACE_THEME_STORAGE_KEY = 'dayrhythm_surface_theme_v1';
export const TRAVEL_STATE_STORAGE_KEY = 'dayrhythm_travel_state_v1';

export function readMigratedStorageBundle() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;
    return migrateAppState(JSON.parse(saved));
  } catch {
    return null;
  }
}
