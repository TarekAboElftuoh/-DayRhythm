/**
 * One-shot safe start: drops caches and moves view preferences aside before the app reads them.
 * Medications, habits, tasks, profile and sync queues are never touched.
 */
export const SAFE_MODE_PARAM = 'safeMode';
export const QUARANTINE_STORAGE_KEY = 'dayrhythm_quarantine_v1';

/** Rebuilt from the account or the network, so they are dropped. Chat history is user data and stays. */
const CACHE_KEYS = ['dayrhythm_gemini_cache_v2', 'dayrhythm_weather_v2', 'dr.emojiCache.v1'];
const CACHE_PREFIXES = ['dayrhythm_offline_cal_v1_', 'dayrhythm_offline_gmail_v1_', 'dr_ai_ctx_', 'dr_ai_vec_'];
/** View preferences: removed only once a copy is stored. */
const PREFERENCE_KEYS = [
  'dayrhythm_capsule_prefs_v1', 'dayrhythm_selected_logo_id_v1', 'dayrhythm_timeline_view',
  'dr.tasksView.v1', 'dr.scheduleSplit.v1',
];

export function safeModeUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.set(SAFE_MODE_PARAM, '1');
  return url.toString();
}

export function quarantineOptionalCaches(storage: Storage): string[] {
  const all = Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? '');
  const caches = all.filter((key) => CACHE_KEYS.includes(key) || CACHE_PREFIXES.some((p) => key.startsWith(p)));
  caches.forEach((key) => storage.removeItem(key));
  const prefs = all.filter((key) => PREFERENCE_KEYS.includes(key));
  if (!prefs.length) return caches;
  try {
    let earlier: Record<string, unknown> = {};
    try { earlier = JSON.parse(storage.getItem(QUARANTINE_STORAGE_KEY) ?? '{}') ?? {}; } catch { /* corrupt */ }
    // The first copy wins: a second safe start must not replace it with defaults.
    const copy = { ...Object.fromEntries(prefs.map((key) => [key, storage.getItem(key)])), ...earlier };
    storage.setItem(QUARANTINE_STORAGE_KEY, JSON.stringify(copy));
  } catch {
    return caches;
  }
  prefs.forEach((key) => storage.removeItem(key));
  return [...caches, ...prefs];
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
