import { describe, expect, it } from 'vitest';
import { resolveAuthDomain } from './authDomain';

const cfg = { projectId: 'proj', authDomain: 'proj.web.app' };

describe('resolveAuthDomain', () => {
  it('keeps the hosted authDomain on web and Android', () => {
    expect(resolveAuthDomain(cfg, {})).toBe('proj.web.app');
    expect(resolveAuthDomain(cfg, undefined)).toBe('proj.web.app');
  });
  it('uses the real Firebase host inside the Windows WebView2 shell', () => {
    expect(resolveAuthDomain(cfg, { __DAYRHYTHM_BORDERLESS__: true })).toBe('proj.firebaseapp.com');
  });
});
