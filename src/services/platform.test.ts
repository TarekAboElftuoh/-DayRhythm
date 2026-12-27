import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveNavPlatform } from './platform';

const stub = (userAgent: string, innerWidth: number, extra: Record<string, unknown> = {}) => {
  vi.stubGlobal('window', { innerWidth, ...extra });
  vi.stubGlobal('navigator', { userAgent });
};

afterEach(() => vi.unstubAllGlobals());

describe('resolveNavPlatform', () => {
  it('keeps a narrow PC window on desktop', () => {
    stub('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36', 500);
    expect(resolveNavPlatform()).toBe('desktop');
  });

  it('treats a phone user agent as mobile at any width', () => {
    stub('Mozilla/5.0 (Linux; Android 15) Chrome/130 Mobile Safari/537.36', 1200);
    expect(resolveNavPlatform()).toBe('mobile');
  });

  it('treats the Android app bridge as mobile', () => {
    stub('Mozilla/5.0 (X11; Linux x86_64)', 1200, { DayRhythmNative: {} });
    expect(resolveNavPlatform()).toBe('mobile');
  });
});
