import { readMigratedStorageBundle } from './coreStorage';

export const SANCTUARY_OVERRIDE_KEY = 'dayrhythm_sanctuary_override_until_v1';

type OverrideStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const defaultStorage = (): OverrideStorage | undefined => {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
};

/** Returns a future epoch ms timestamp, or 0 if unset, invalid, or already expired. */
export function normalizeSanctuaryOverrideUntilMs(raw: unknown, nowMs = Date.now()): number {
  const parsed = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(parsed)) return 0;
  const rounded = Math.round(parsed);
  return rounded > nowMs ? rounded : 0;
}

/** Read-only on load (never writes to localStorage). */
export function readSanctuaryOverrideUntilMs(nowMs = Date.now(), storage = defaultStorage()): number {
  try {
    const raw = storage?.getItem(SANCTUARY_OVERRIDE_KEY);
    if (raw !== null && raw !== undefined) return normalizeSanctuaryOverrideUntilMs(raw, nowMs);
    const migrated = readMigratedStorageBundle();
    return migrated ? normalizeSanctuaryOverrideUntilMs(migrated.sanctuaryOverrideUntilMs, nowMs) : 0;
  } catch {
    return 0;
  }
}

/** Persist on explicit user actions or accepted sync frames only. */
export function writeSanctuaryOverrideUntilMs(
  untilMs: number,
  nowMs = Date.now(),
  storage = defaultStorage()
): number {
  const effective = normalizeSanctuaryOverrideUntilMs(untilMs, nowMs);
  try {
    if (effective > 0) storage?.setItem(SANCTUARY_OVERRIDE_KEY, String(effective));
    else storage?.removeItem(SANCTUARY_OVERRIDE_KEY);
  } catch {
    // ignore quota / private mode errors
  }
  return effective;
}
