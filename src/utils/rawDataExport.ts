/** Last-resort export from the crash screen: stored app data as is, without any credential. */
import { saveJsonFile } from './saveJsonFile';

const APP_KEY = /^(dayrhythm|dr[._:])/i;
const SECRET_KEY = /api_?key|oauth|refresh|pkce|token|auth|secret|password|credential/i;
const SECRET_FIELD = /(api_?key|token|secret|password|authorization|credential)s?$/i;

export function collectRawAppData(storage: Storage): Record<string, unknown> {
  const entries: Record<string, unknown> = {};
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key || !APP_KEY.test(key) || SECRET_KEY.test(key)) continue;
    const raw = storage.getItem(key) ?? '';
    try {
      entries[key] = JSON.parse(raw, (field, value: unknown) => (SECRET_FIELD.test(field) ? undefined : value));
    } catch {
      entries[key] = raw; // Corrupt values are what support needs to see.
    }
  }
  return entries;
}

export async function exportRawAppData(): Promise<boolean> {
  try {
    const entries = collectRawAppData(window.localStorage);
    const stamp = new Date().toISOString();
    return await saveJsonFile(
      `dayrhythm-raw-${stamp.slice(0, 10)}.json`,
      JSON.stringify({ app: 'DayRhythm', kind: 'raw-recovery', exportedAtIso: stamp, entries }, null, 2),
    );
  } catch {
    return false;
  }
}
