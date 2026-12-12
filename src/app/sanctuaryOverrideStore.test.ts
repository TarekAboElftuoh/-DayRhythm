import { describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY } from '../utils/appHelpers/storage';
import {
  normalizeSanctuaryOverrideUntilMs,
  readSanctuaryOverrideUntilMs,
  SANCTUARY_OVERRIDE_KEY,
  writeSanctuaryOverrideUntilMs,
} from './sanctuaryOverrideStore';

function makeMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: vi.fn((k: string) => map.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => { map.set(k, String(v)); }),
    removeItem: vi.fn((k: string) => { map.delete(k); }),
    map,
  };
}

describe('sanctuaryOverrideStore (APP-11)', () => {
  const NOW = 1_750_000_000_000;

  it('normalizes future timestamps and zeroes expired or invalid values', () => {
    expect(normalizeSanctuaryOverrideUntilMs(NOW + 60_000, NOW)).toBe(NOW + 60_000);
    expect(normalizeSanctuaryOverrideUntilMs(String(NOW + 12_345.4), NOW)).toBe(NOW + 12_345);
    expect(normalizeSanctuaryOverrideUntilMs(NOW - 1, NOW)).toBe(0);
    expect(normalizeSanctuaryOverrideUntilMs(0, NOW)).toBe(0);
    expect(normalizeSanctuaryOverrideUntilMs('bad', NOW)).toBe(0);
    expect(normalizeSanctuaryOverrideUntilMs(undefined, NOW)).toBe(0);
  });

  it('reads dedicated or legacy bundle without ever writing to localStorage on load', () => {
    const expired = makeMemoryStorage({ [SANCTUARY_OVERRIDE_KEY]: String(NOW - 5000) });
    expect(readSanctuaryOverrideUntilMs(NOW, expired)).toBe(0);
    expect(expired.setItem).not.toHaveBeenCalled();
    expect(expired.removeItem).not.toHaveBeenCalled();

    const active = makeMemoryStorage({ [SANCTUARY_OVERRIDE_KEY]: String(NOW + 90_000) });
    expect(readSanctuaryOverrideUntilMs(NOW, active)).toBe(NOW + 90_000);
    expect(active.setItem).not.toHaveBeenCalled();

    const legacyOnly = makeMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({ schemaVersion: 3, sanctuaryOverrideUntilMs: NOW + 120_000 }),
    });
    expect(readSanctuaryOverrideUntilMs(NOW, legacyOnly)).toBe(NOW + 120_000);
    expect(legacyOnly.setItem).not.toHaveBeenCalled();
    expect(legacyOnly.removeItem).not.toHaveBeenCalled();
  });

  it('persists explicit zero and cleans legacy bundle on clear so reload never resurrects override', () => {
    const future = NOW + 300_000;
    const store = makeMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({ schemaVersion: 3, sanctuaryOverrideUntilMs: future, keepMe: 1 }),
    });
    expect(writeSanctuaryOverrideUntilMs(future, NOW, store)).toBe(future);
    expect(store.setItem).toHaveBeenCalledWith(SANCTUARY_OVERRIDE_KEY, String(future));

    expect(writeSanctuaryOverrideUntilMs(0, NOW, store)).toBe(0);
    expect(store.map.get(SANCTUARY_OVERRIDE_KEY)).toBe('0');
    expect(JSON.parse(store.map.get(STORAGE_KEY) || '{}')).toEqual({ schemaVersion: 3, keepMe: 1 });
    expect(readSanctuaryOverrideUntilMs(NOW, store)).toBe(0);
  });

  it('supersedes an unexpired legacy bundle when dedicated key holds cleared sentinel', () => {
    const store = makeMemoryStorage({
      [SANCTUARY_OVERRIDE_KEY]: '0',
      [STORAGE_KEY]: JSON.stringify({ schemaVersion: 3, sanctuaryOverrideUntilMs: NOW + 600_000 }),
    });
    expect(readSanctuaryOverrideUntilMs(NOW, store)).toBe(0);
    expect(store.setItem).not.toHaveBeenCalled();
  });
});
