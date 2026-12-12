import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUTO_SUN_OVERRIDE_KEY } from '../app/autoSunThemeStore';
import {
  capsuleShellClass,
  createInitialCapsuleState,
  EMPTY_STATE,
  formatNumericCountdown,
  liveClock,
  readCapsuleSunMode,
  resolveCapsuleView,
  SUN_MODE_KEY,
} from './capsuleModel';
import { DesktopCapsule } from './DesktopCapsule';

function makeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('capsuleModel & DesktopCapsule', () => {
  it('formats countdowns and liveClock transitions cleanly', () => {
    expect(formatNumericCountdown(0)).toBe('00:00');
    expect(formatNumericCountdown(-5000)).toBe('00:00');
    expect(formatNumericCountdown(59_100)).toBe('01:00');
    expect(formatNumericCountdown(3_661_000)).toBe('1:01:01');

    expect(liveClock(0, 'الآن', false, 1000)).toEqual({ text: '00:00', urgent: false });
    expect(liveClock(1000 + 45_000, '', false, 1000)).toEqual({ text: '00:45', urgent: true });
    expect(liveClock(1000 + 125_000, '', false, 1000)).toEqual({ text: '02:05', urgent: false });
  });

  it('resolves Sun mode with precedence: URL > payload > active override > localStorage', () => {
    const now = 1_700_000_000_000;
    vi.stubGlobal('window', {
      localStorage: makeStorage({
        [SUN_MODE_KEY]: '1',
        [AUTO_SUN_OVERRIDE_KEY]: JSON.stringify({ sunMode: false, untilEpochMs: now + 60_000 }),
      }),
    });

    expect(readCapsuleSunMode({}, '?sun=1', now)).toBe(true);
    expect(readCapsuleSunMode({ sunMode: true }, '?sun=0', now)).toBe(false);
    expect(readCapsuleSunMode({ sunMode: true }, '', now)).toBe(true);
    expect(readCapsuleSunMode({ theme: 'sun' }, '', now)).toBe(true);
    expect(readCapsuleSunMode({ theme: 'dark' }, '', now)).toBe(false);
    // Active auto-sun override wins over base SUN_MODE_KEY
    expect(readCapsuleSunMode({}, '', now)).toBe(false);
    // Expired override falls back to base SUN_MODE_KEY
    expect(readCapsuleSunMode({}, '', now + 120_000)).toBe(true);
  });

  it('rolls primary from upcomingQueue and computes battery state', () => {
    const now = 1_700_000_000_000;
    const view = resolveCapsuleView(
      {
        ...EMPTY_STATE,
        title: 'قديم',
        targetEpochMs: now - 10_000,
        upcomingQueue: [
          {
            emoji: '🕌',
            title: 'صلاة المغرب',
            countdownText: '05:00',
            isNow: false,
            isUrgent: false,
            targetEpochMs: now + 300_000,
          },
        ],
        phoneCharging: true,
        phoneBatteryPct: 90,
        phoneChargeLimitPct: 90,
        phoneChargeEtaMin: 0,
      },
      now,
    );

    expect(view.activePrimary.title).toBe('صلاة المغرب');
    expect(view.primary.text).toBe('05:00');
    expect(view.showBattery).toBe(true);
    expect(view.batteryFull).toBe(true);
    expect(view.tooltip).toContain('⚡ بطارية الهاتف 90%');
  });

  it('keeps shimmer on by default and removes its layer when disabled', () => {
    expect(capsuleShellClass(undefined)).toContain('dr-widget-shimmer');
    expect(capsuleShellClass(true)).toContain('dr-widget-shimmer');
    expect(capsuleShellClass(false)).toBe('dr-capsule-surface');
  });

  it('creates demo state and renders capsule with shimmer, <bdi>, and semantic tokens', () => {
    const demo = createInitialCapsuleState('?demo=1', 100_000);
    expect(demo.hasSecondaryTimer).toBe(true);
    expect(demo.phoneBatteryPct).toBe(82);

    vi.stubGlobal('window', {
      location: { search: '?demo=1&sun=1' },
      localStorage: makeStorage(),
    });
    vi.stubGlobal('document', { visibilityState: 'visible' });

    const html = renderToStaticMarkup(React.createElement(DesktopCapsule));
    expect(html).toContain('dr-capsule-surface');
    expect(html).toContain('dr-widget-shimmer');
    expect(html).toContain('data-shimmer-paused="false"');
    expect(html).toContain('border-[var(--border-subtle)]');
    expect(html).toContain('<bdi dir="ltr">82%</bdi>');
    expect(html).not.toContain('bg-black');
    expect(html).not.toContain('backdrop-');
  });
});
