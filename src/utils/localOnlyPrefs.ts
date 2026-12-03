/**
 * Batch 13a: settings that belong to one device. They are never written to the account; the value
 * an older build left in the cloud is copied here once, then ignored.
 * (Language and Gemini auto-run were never in the cloud, so they need no migration.)
 */
export const LOCAL_ONLY_MIGRATED_KEY = 'dayrhythm_local_only_migrated_v1';
export const LANGUAGE_STORAGE_KEY = 'dayrhythm_language_v1';

export type LocalOnlyName = 'surfaceTheme' | 'deviceSettings' | 'sunMode' | 'capsule';

type Obj = Record<string, unknown>;

/** Where each device-only value sits in a cloud payload: [top-level field, nested keys]. */
const LOCATIONS: Record<LocalOnlyName, [string, string[]]> = {
  surfaceTheme: ['surfaceTheme', []],
  deviceSettings: ['deviceSettings', []],
  sunMode: ['appSettings', ['sunMode']],
  capsule: ['uiPrefs', ['capsuleOrientation', 'capsuleSize']],
};
const NAMES = Object.keys(LOCATIONS) as LocalOnlyName[];

/** No longer written; old values are still read. */
const RETIRED_FIELDS = [
  'streaks', 'isFridayMode', 'dailyCommitmentDays', 'dailyCommitmentDoneToday',
  'waterTargetDays', 'waterTargetDoneToday',
];

function has(o: Obj, name: LocalOnlyName): boolean {
  const [field, keys] = LOCATIONS[name];
  const value = o[field];
  if (value === undefined) return false;
  return keys.length === 0 || keys.some((k) => (value as Obj | null)?.[k] !== undefined);
}

function drop(o: Obj, name: LocalOnlyName): void {
  const [field, keys] = LOCATIONS[name];
  if (keys.length === 0) {
    delete o[field];
    return;
  }
  const value = o[field];
  if (!value || typeof value !== 'object') return;
  const next = { ...(value as Obj) };
  keys.forEach((k) => delete next[k]);
  if (Object.keys(next).length === 0) delete o[field];
  else o[field] = next;
}

/** Cloud write: device-only and retired fields never leave the device. */
export function toCloudPayload<T extends object>(payload: T): T {
  const out = { ...payload } as Obj;
  NAMES.forEach((name) => drop(out, name));
  RETIRED_FIELDS.forEach((field) => delete out[field]);
  return out as T;
}

function readMigrated(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_ONLY_MIGRATED_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

export const isLocalOnlyMigrated = (name: LocalOnlyName): boolean => readMigrated().has(name);

/** Cloud read: keeps each device-only value the first time it is seen, strips it afterwards. */
export function takeLocalOnlyOnce<T extends object>(remote: T): T {
  const done = readMigrated();
  const out = { ...remote } as Obj;
  let marked = false;
  for (const name of NAMES) {
    if (!has(out, name)) continue;
    if (done.has(name)) drop(out, name);
    else {
      done.add(name);
      marked = true;
    }
  }
  if (marked) {
    try { localStorage.setItem(LOCAL_ONLY_MIGRATED_KEY, JSON.stringify([...done])); } catch { /* ignore */ }
  }
  return out as T;
}
