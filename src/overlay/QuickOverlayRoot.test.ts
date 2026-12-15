import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WidgetSnapshotV1 } from '../app/widgetSnapshotBuilder';
import { QuickOverlayRoot, resolveQuickOverlaySun } from './QuickOverlayRoot';

function makeSnapshot(overrides: Partial<WidgetSnapshotV1> = {}): WidgetSnapshotV1 {
  return {
    v: 1,
    generatedAtMs: 1_700_000_000_000,
    todayIso: '2026-06-15',
    timeZone: 'Africa/Cairo',
    theme: 'dark',
    autoSun: false,
    sunriseEpochMs: 0,
    maghribEpochMs: 0,
    sleepEpochMs: 0,
    tasks: [],
    habits: [],
    timeline: [],
    nowCard: {
      title: 'صلاة العصر',
      subtitle: '03:30 م',
      emoji: '🕌',
      kind: 'prayer',
      isNow: false,
      time12h: '03:30 م',
      targetEpochMs: 0,
      durationMin: 20,
    },
    prayers: [],
    ...overrides,
  };
}

function makeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('QuickOverlayRoot Sun theme, edge guard & shimmer', () => {
  it('resolves Sun theme from snapshot, autoSun solar rollover, and localStorage fallback', () => {
    expect(resolveQuickOverlaySun(makeSnapshot({ theme: 'sun', autoSun: false }))).toBe(true);
    expect(resolveQuickOverlaySun(makeSnapshot({ theme: 'dark', autoSun: false }))).toBe(false);

    const sunrise = Date.UTC(2026, 5, 15, 3, 0, 0);
    const maghrib = Date.UTC(2026, 5, 15, 16, 0, 0);
    const snap = makeSnapshot({
      theme: 'dark',
      autoSun: true,
      generatedAtMs: sunrise + 60_000,
      sunriseEpochMs: sunrise,
      maghribEpochMs: maghrib,
    });
    // Manual dark override holds until maghrib, then after next sunrise rolls to sun
    expect(resolveQuickOverlaySun(snap, sunrise + 2 * 3_600_000)).toBe(false);
    expect(resolveQuickOverlaySun(snap, maghrib + 60_000)).toBe(false);
    expect(resolveQuickOverlaySun(snap, sunrise + 86_400_000 + 60_000)).toBe(true);

    vi.stubGlobal('window', { localStorage: makeStorage({ dayrhythm_sun_mode_v1: '1' }) });
    expect(resolveQuickOverlaySun(null)).toBe(true);

    vi.stubGlobal('window', { localStorage: makeStorage({ dayrhythm_sun_mode_v1: '0' }) });
    expect(resolveQuickOverlaySun(null)).toBe(false);
  });

  it('renders 28px edge guard, Sun-safe tokens, <bdi> clock, and visibility-gated shimmer', () => {
    const snap = makeSnapshot({ theme: 'sun' });
    vi.stubGlobal('window', {
      DayRhythmQuick: { getSnapshotJson: () => JSON.stringify(snap) },
      localStorage: makeStorage(),
    });
    vi.stubGlobal('document', { visibilityState: 'visible' });

    const htmlVisible = renderToStaticMarkup(React.createElement(QuickOverlayRoot));
    expect(htmlVisible).toContain('px-7');
    expect(htmlVisible).toContain('pb-[max(28px,env(safe-area-inset-bottom))]');
    expect(htmlVisible).toContain('dr-widget-shimmer');
    expect(htmlVisible).toContain('data-shimmer-paused="false"');
    expect(htmlVisible).toContain('<bdi dir="ltr">03:30 م</bdi>');
    expect(htmlVisible).toContain('<bdi dir="ltr">+1</bdi>');
    expect(htmlVisible).toContain('bg-[var(--bg-locked)]');
    expect(htmlVisible).toContain('border-[var(--border-subtle)]');
    expect(htmlVisible).not.toContain('bg-black/');
    expect(htmlVisible).not.toContain('#7FFFD4');
    expect(htmlVisible).not.toContain('backdrop-');

    vi.stubGlobal('document', { visibilityState: 'hidden' });
    const htmlHidden = renderToStaticMarkup(React.createElement(QuickOverlayRoot));
    expect(htmlHidden).toContain('data-shimmer-paused="true"');
  });
});
