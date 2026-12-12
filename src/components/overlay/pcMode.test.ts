import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CapsulePreview } from './CapsulePreview';
import { CapsuleSettingsCard } from './CapsuleSettingsCard';

describe('PC Mode capsule preview & version-skew prefs (Track A2 / Item 3)', () => {
  it('toggles dr-widget-shimmer class cleanly instead of pausing (F6)', () => {
    const onHtml = renderToStaticMarkup(
      createElement(CapsulePreview, { orientation: 'horizontal', size: 'md', shimmerEnabled: true }),
    );
    const offHtml = renderToStaticMarkup(
      createElement(CapsulePreview, { orientation: 'vertical', size: 'lg', shimmerEnabled: false }),
    );
    expect(onHtml).toContain('dr-capsule-surface');
    expect(onHtml).toContain('dr-widget-shimmer');
    expect(offHtml).toContain('dr-capsule-surface');
    expect(offHtml).not.toContain('dr-widget-shimmer');
  });

  it('shows shimmer and visibility switches on modern EXE and falls back on older EXE', () => {
    const modernHtml = renderToStaticMarkup(
      createElement(CapsuleSettingsCard, {
        isNativeWindowsExe: true,
        capsulePrefs: { orientation: 'horizontal', size: 'md' },
        updateCapsule: vi.fn(),
        winPrefs: { autoLaunch: true, capsuleVisible: true, capsuleShimmer: false, secondaryAlerts: true },
        setWinPref: vi.fn(),
      }),
    );
    expect(modernHtml).toContain('اللمعان الزجاجي');
    expect(modernHtml).toContain('win-capsule-visible-label');
    expect(modernHtml).not.toContain('إظهار الآن');

    const legacyHtml = renderToStaticMarkup(
      createElement(CapsuleSettingsCard, {
        isNativeWindowsExe: true,
        capsulePrefs: { orientation: 'horizontal', size: 'md' },
        updateCapsule: vi.fn(),
        winPrefs: { autoLaunch: true },
        setWinPref: vi.fn(),
      }),
    );
    expect(legacyHtml).toContain('إظهار الآن');
    expect(legacyHtml).not.toContain('اللمعان الزجاجي');
  });
});
