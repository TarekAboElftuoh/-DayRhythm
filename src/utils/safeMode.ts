/**
 * One-shot safe start: moves optional caches and view preferences aside before the app reads them.
 * Medications, habits, tasks, profile and sync queues are never touched.
 */
export const SAFE_MODE_PARAM = 'safeMode';
export const QUARANTINE_STORAGE_KEY = 'dayrhythm_quarantine_v1';

const OPTIONAL_KEYS = [
  'dayrhythm_gemini_cache_v2', 'dayrhythm_gemini_chats_v1', 'dayrhythm_weather_v2', 'dr.emojiCache.v1',
  'dayrhythm_capsule_prefs_v1', 'dayrhythm_selected_logo_id_v1', 'dayrhythm_timeline_view',
  'dr.tasksView.v1', 'dr.scheduleSplit.v1',
];
const OPTIONAL_PREFIXES = ['dayrhythm_offline_cal_v1_', 'dayrhythm_offline_gmail_v1_', 'dr_ai_ctx_', 'dr_ai_vec_'];

export function safeModeUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.set(SAFE_MODE_PARAM, '1');
  return url.toString();
}

export function quarantineOptionalCaches(storage: Storage): string[] {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? '')
    .filter((key) => OPTIONAL_KEYS.includes(key) || OPTIONAL_PREFIXES.some((p) => key.startsWith(p)));
  const kept = Object.fromEntries(keys.map((key) => [key, storage.getItem(key)]));
  try {
    if (keys.length) storage.setItem(QUARANTINE_STORAGE_KEY, JSON.stringify(kept));
  } catch { /* Storage full: these are caches, removing them is still the way out of the loop. */ }
  keys.forEach((key) => storage.removeItem(key));
  return keys;
}

/** Call before the app is imported. */
export function applySafeModeIfRequested(): boolean {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get(SAFE_MODE_PARAM) !== '1') return false;
    url.searchParams.delete(SAFE_MODE_PARAM);
    window.history.replaceState(window.history.state, '', url.toString());
    quarantineOptionalCaches(window.localStorage);
    return true;
  } catch {
    return false;
  }
}
