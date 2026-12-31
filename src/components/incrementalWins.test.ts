import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TopBar } from './TopBar';
import { TopBarUpdateBanner } from './TopBarUpdateBanner';
import type { UpdateCheckResult } from '../services/updateCheckService';

const MOCK_UPDATE: UpdateCheckResult = {
  hasUpdate: true,
  currentVersion: 'v2.4.0',
  latestVersion: 'v2.5.0',
  releaseName: 'v2.5.0',
  releasePageUrl: 'https://github.com/example/DayRhythm/releases/tag/v2.5.0',
  downloadUrl: 'https://github.com/example/DayRhythm/releases/latest',
  apkUrl: 'https://github.com/example/DayRhythm/releases/download/v2.5.0/app.apk',
  exeUrl: null,
  releaseNotes: '',
  checkedAtMs: Date.now(),
};

describe('Incremental UI & Startup Wins (#2, #4, #5)', () => {
  it('Win #2: keeps update banner out of TopBar while keeping Settings indicator badge', () => {
    const html = renderToStaticMarkup(
      React.createElement(TopBar, {
        activeTab: 'dashboard',
        isMobileKeyboardOpen: false,
        onSelectTab: () => {},
        language: 'ar',
        quietMode: 'normal',
        onSetQuietMode: () => {},
        onOpenSettings: () => {},
        availableUpdate: MOCK_UPDATE,
      }),
    );
    expect(html).not.toContain('data-update-banner');
    expect(html).toContain('يتوفر تحديث');

    const bannerHtml = renderToStaticMarkup(
      React.createElement(TopBarUpdateBanner, {
        language: 'ar',
        availableUpdate: MOCK_UPDATE,
        isMobileEnv: true,
        onDismissUpdate: () => {},
      }),
    );
    expect(bannerHtml).toContain('data-update-banner');
    expect(bannerHtml).toContain('v2.5.0');
    expect(bannerHtml).toContain('min-h-[44px]');
  });

  it('Win #4: gates all 4 lazy DashboardView modals until opened, keeps them through exit, and keeps logos compact', () => {
    const dashSrc = fs.readFileSync(path.resolve(import.meta.dirname, 'DashboardView.tsx'), 'utf8');
    expect(dashSrc).toMatch(/newEventMounted = useExitLinger\(d\.newEventModalOpen\)[\s\S]*newEventMounted && <Suspense/);
    expect(dashSrc).toMatch(/confirmMounted = useExitLinger\(hasConfirmModal\)[\s\S]*confirmMounted && <Suspense/);
    expect(dashSrc).toMatch(/deleteMedMounted = useExitLinger\(Boolean\(d\.pendingDeleteMed\)\)[\s\S]*deleteMedMounted && <Suspense/);
    expect(dashSrc).toMatch(/habitMounted = useExitLinger\(d\.habitModalOpen\)[\s\S]*habitMounted && <Suspense/);

    const imgDir = path.resolve(import.meta.dirname, '../assets/images');
    const logos = fs.readdirSync(imgDir).filter((f) => f.startsWith('logo_v2_') && f.endsWith('.jpg'));
    expect(logos.length).toBe(5);
    const totalBytes = logos.reduce((sum, f) => sum + fs.statSync(path.join(imgDir, f)).size, 0);
    expect(totalBytes).toBeLessThan(150 * 1024);
  });
});
