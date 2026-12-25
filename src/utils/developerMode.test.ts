// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  guardDeveloperModeInput,
  isDeveloperMode,
  recordVersionTap,
  setDeveloperMode,
  subscribeDeveloperMode,
} from './developerMode';

function tapVersion(times: number): void {
  for (let tap = 0; tap < times; tap++) recordVersionTap();
}

describe('developer mode', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to User Mode', () => {
    expect(isDeveloperMode()).toBe(false);
  });

  it('toggles on each group of seven taps and notifies subscribers', () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeDeveloperMode(onChange);
    try {
      tapVersion(6);
      expect(isDeveloperMode()).toBe(false);
      tapVersion(1);
      expect(isDeveloperMode()).toBe(true);
      expect(localStorage.getItem('dayrhythm_developer_mode')).toBe('true');
      tapVersion(6);
      expect(isDeveloperMode()).toBe(true);
      tapVersion(1);
      expect(isDeveloperMode()).toBe(false);
      expect(localStorage.getItem('dayrhythm_developer_mode')).toBe('false');
      expect(onChange.mock.calls).toEqual([[true], [false]]);
    } finally {
      unsubscribe();
    }
  });

  it('starts a fresh sequence after three seconds', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    tapVersion(6);
    now.mockReturnValue(3_001);
    tapVersion(1);
    expect(isDeveloperMode()).toBe(false);
    tapVersion(6);
    expect(isDeveloperMode()).toBe(true);
  });

  it.each([false, true])('guards F12, Tab and right-click when developer mode is %s', (enabled) => {
    setDeveloperMode(enabled);
    window.addEventListener('keydown', guardDeveloperModeInput, true);
    document.addEventListener('contextmenu', guardDeveloperModeInput, true);
    try {
      for (const key of ['F12', 'Tab', 'Enter']) {
        const event = new KeyboardEvent('keydown', { key, cancelable: true });
        expect(window.dispatchEvent(event)).toBe(enabled || key === 'Enter');
      }
      const rightClick = new MouseEvent('contextmenu', { button: 2, cancelable: true });
      expect(document.dispatchEvent(rightClick)).toBe(enabled);
    } finally {
      window.removeEventListener('keydown', guardDeveloperModeInput, true);
      document.removeEventListener('contextmenu', guardDeveloperModeInput, true);
    }
  });
});
