import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

const load = async () => ({ ...await import('./providerMode'), ...await import('./memory/accountScope') });

describe('assistant engine choice', () => {
  it('keeps a signed-out choice and tells the UI', async () => {
    const { getProviderMode, setProviderMode, subscribeProviderMode } = await load();
    const seen = vi.fn();
    const stop = subscribeProviderMode(seen);
    expect(getProviderMode(undefined, true)).toBe('auto');
    expect(setProviderMode('local')).toBe(true);
    expect(getProviderMode(undefined, true)).toBe('local');
    expect(seen).toHaveBeenCalledTimes(1);
    stop();
  });

  it('honours the last account\'s Local Only before sign-in is restored, then stays per account', async () => {
    localStorage.setItem('dayrhythm_active_uid_v1', 'a');
    localStorage.setItem('dr_ai_mode_a', 'local');
    const { getProviderMode, switchAiAccount } = await load();
    expect(getProviderMode()).toBe('local');
    switchAiAccount('b', () => () => undefined, 'a');
    expect(getProviderMode()).toBe('cloud');
  });

  it('refuses a write from a finished account', async () => {
    const { getAiAccount, setProviderMode, switchAiAccount } = await load();
    const old = getAiAccount();
    switchAiAccount('b', () => () => undefined);
    expect(setProviderMode('local', old)).toBe(false);
  });
});
