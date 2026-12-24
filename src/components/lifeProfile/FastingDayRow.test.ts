import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { breakFastTarget, FastingDayView } from './FastingDayRow';
import { DayModesSection } from './DayModesSection';
import { DashboardStatusStrip } from '../dashboard/DashboardStatusStrip';
import type { DashboardController } from '../dashboard/useDashboardController';

const fasting = { isFastingToday: true, autoFastToday: true, fastingReasonAr: 'صيام تلقائي (الخميس)' };

const settings = (isFastingToday: boolean) =>
  renderToStaticMarkup(createElement(DayModesSection, {
    language: 'ar', onToggleLanguage: vi.fn(), lowEnergyActive: false, onToggleLowEnergyToday: vi.fn(),
    travelActive: false, onOpenTravel: vi.fn(),
    fastingDay: { ...fasting, isFastingToday, onChange: vi.fn() },
  }));

const view = (confirming: boolean) =>
  renderToStaticMarkup(createElement(FastingDayView, {
    ...fasting, confirming, onAsk: vi.fn(), onCancel: vi.fn(), onBreak: vi.fn(), onResume: vi.fn(),
  }));

describe('fasting today', () => {
  it('keeps the auto-fast banner off the Today dashboard', () => {
    const d = {
      calendarConnected: true, phoneBattery: null, phoneChargeLimitPct: 80, activeTimeZone: 'Africa/Cairo',
      dailyRhythmPlan: { ...fasting, bedtimeMin: 1380, wakeMin: 300 },
      onChangeFastingOverride: vi.fn(),
    } as unknown as DashboardController;
    const html = renderToStaticMarkup(createElement(DashboardStatusStrip, { d }));
    expect(html).not.toContain('صيام');
    expect(html).not.toContain('إفطار');
  });

  it('shows status and iftar in Settings without an armed confirm', () => {
    const html = settings(true);
    expect(html).toContain('صيام تلقائي (الخميس)');
    expect(html).toContain('إفطار اليوم');
    expect(html).not.toContain('تأكيد الإفطار');
  });

  it('asks before breaking the fast', () => {
    expect(view(true)).toContain('تأكيد الإفطار');
    expect(breakFastTarget(true)).toBe('normal');
    expect(breakFastTarget(false)).toBe('auto');
  });

  it('keeps reverting a normal-day override one tap away', () => {
    expect(settings(false)).toContain('العودة للصيام');
  });
});
