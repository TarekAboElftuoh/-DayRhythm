import { afterEach, describe, expect, it, vi } from 'vitest';
import { shouldAutoFocusComposer } from './composerFocus';

function mockEnvironment(opts: {
  androidBridge?: boolean;
  userAgent?: string;
  coarsePointer?: boolean;
}) {
  const win: Record<string, unknown> = {
    matchMedia: (query: string) => ({
      matches: query === '(pointer: coarse)' ? Boolean(opts.coarsePointer) : false,
    }),
  };
  if (opts.androidBridge) {
    win.DayRhythmNative = {};
  }
  vi.stubGlobal('window', win);
  vi.stubGlobal('navigator', { userAgent: opts.userAgent ?? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('shouldAutoFocusComposer', () => {
  it('returns false when Android native bridge is present', () => {
    mockEnvironment({ androidBridge: true, coarsePointer: false });
    expect(shouldAutoFocusComposer()).toBe(false);
  });

  it('returns false for mobile user agents', () => {
    mockEnvironment({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; CPH2585) AppleWebKit/537.36 Mobile Safari/537.36',
      coarsePointer: false,
    });
    expect(shouldAutoFocusComposer()).toBe(false);
  });

  it('returns false on desktop with coarse pointer', () => {
    mockEnvironment({ coarsePointer: true });
    expect(shouldAutoFocusComposer()).toBe(false);
  });

  it('returns true on desktop with fine pointer and no mobile bridge/UA', () => {
    mockEnvironment({ coarsePointer: false });
    expect(shouldAutoFocusComposer()).toBe(true);
  });
});
