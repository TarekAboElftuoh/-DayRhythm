/** Last-resort export from the crash screen: stored app data as is, without any credential. */
import { saveJsonFile } from './saveJsonFile';

const APP_KEY = /^(dayrhythm|dr[._:])/i;
const SECRET_KEY = /api_?key|oauth|refresh|pkce|token|auth|secret|password|credential/i;
const SECRET_FIELD = /(api_?key|token|secret|password|authorization|credential)s?$/i;

/** Credential shapes inside any string, including truncated JSON that cannot be parsed. */
const SECRET_TEXT: Array<[RegExp, string]> = [
  [/((?:api_?key|token|secret|password|authorization|credential)s?\\*"\s*:\s*\\*")[^"\\]+/gi, '$1[redacted]'],
  [/([?&](?:key|api_?key|access_token|token|secret)=)[^&"\s\\]+/gi, '$1[redacted]'],
  [/AIza[\w-]{10,}|ya29\.[\w.-]+|1\/\/[\w-]{20,}|eyJ[\w-]+\.[\w-]+\.[\w-]*|Bearer\s+[\w.~+/=-]+/g, '[redacted]'],
];
const scrub = (text: string) => SECRET_TEXT.reduce((out, [pattern, to]) => out.replace(pattern, to), text);

export function collectRawAppData(storage: Storage): Record<string, unknown> {
  const entries: Record<string, unknown> = {};
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key || !APP_KEY.test(key) || SECRET_KEY.test(key)) continue;
    const raw = storage.getItem(key) ?? '';
    try {
      entries[key] = JSON.parse(raw, (field, value: unknown) => {
        if (SECRET_FIELD.test(field)) return undefined;
        return typeof value === 'string' ? scrub(value) : value;
      });
    } catch {
      entries[key] = scrub(raw); // Corrupt values are what support needs to see.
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
