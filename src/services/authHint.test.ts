import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_HINT_STORAGE_KEY, clearAuthHint, deriveAuthStatus, readAuthHint, writeAuthHint } from './authHint';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}


describe('authHint', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memStorage());
  });

  it('is empty without a stored user', () => {
    expect(readAuthHint()).toBeNull();
  });

  it('round-trips uid and email, and clears on demand', () => {
    writeAuthHint({ uid: 'u1', email: 'a@b.c' });
    expect(readAuthHint()).toEqual({ uid: 'u1', email: 'a@b.c' });
    clearAuthHint();
    expect(readAuthHint()).toBeNull();
  });

  it('ignores corrupt or uid-less records', () => {
    localStorage.setItem(AUTH_HINT_STORAGE_KEY, '{nope');
    expect(readAuthHint()).toBeNull();
    localStorage.setItem(AUTH_HINT_STORAGE_KEY, JSON.stringify({ email: 'x' }));
    expect(readAuthHint()).toBeNull();
  });

  it('shows the sign-in button only when signed out is confirmed', () => {
    expect(deriveAuthStatus(false, false)).toBe('restoring');
    expect(deriveAuthStatus(false, true)).toBe('signedIn');
    expect(deriveAuthStatus(true, false)).toBe('signedOut');
  });
});
