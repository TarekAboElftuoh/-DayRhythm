import { STORAGE_KEY } from '../utils/appHelpers/storage';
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

/** Strips legacy sanctuaryOverrideUntilMs from the core storage bundle (explicit writes only). */
function clearLegacySanctuaryOverride(storage: OverrideStorage | undefined): void {
  if (!storage) return;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    if (!Object.prototype.hasOwnProperty.call(parsed, 'sanctuaryOverrideUntilMs')) return;
    const cleaned = { ...(parsed as Record<string, unknown>) };
    delete cleaned.sanctuaryOverrideUntilMs;
    storage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // ignore corrupt legacy JSON or quota errors; dedicated '0' sentinel still supersedes it
  }
}

/** Read-only on load (never writes to localStorage). */
export function readSanctuaryOverrideUntilMs(nowMs = Date.now(), storage = defaultStorage()): number {
  try {
    if (!storage) return 0;
    const raw = storage.getItem(SANCTUARY_OVERRIDE_KEY);
    if (raw !== null && raw !== undefined) return normalizeSanctuaryOverrideUntilMs(raw, nowMs);
    const migrated = readMigratedStorageBundle(storage);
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
    // Persist explicit '0' on clear so reload never falls back to an unexpired legacy bundle entry.
    storage?.setItem(SANCTUARY_OVERRIDE_KEY, String(effective));
  } catch {
    // ignore quota / private mode errors
  }
  clearLegacySanctuaryOverride(storage);
  return effective;
}
