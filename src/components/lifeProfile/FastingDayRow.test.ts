import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { breakFastTarget, FastingDayView, liftDeclinedSpecialFast } from './FastingDayRow';
import { DayModesSection } from './DayModesSection';
import { DashboardStatusStrip } from '../dashboard/DashboardStatusStrip';
import type { DashboardController } from '../dashboard/useDashboardController';
import { loadSpecialFastDecisions, SPECIAL_FAST_DECISIONS_KEY } from '../../utils/specialFastDecisions';

const fasting = { isFastingToday: true, autoFastToday: true, fastingReasonAr: 'صيام تلقائي (الخميس)' };

const settings = (isFastingToday: boolean) =>
  renderToStaticMarkup(createElement(DayModesSection, {
    language: 'ar', onToggleLanguage: vi.fn(), lowEnergyActive: false, onToggleLowEnergyToday: vi.fn(),
    travelActive: false, onOpenTravel: vi.fn(),
    fastingDay: { todayIso: '2026-12-24', ...fasting, isFastingToday, onChange: vi.fn() },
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

  it('lifts a declined special fast on resume, and only then', () => {
    const store = new Map([[SPECIAL_FAST_DECISIONS_KEY, '{"2026-12-24":"normal"}']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    liftDeclinedSpecialFast('2026-12-23');
    expect(loadSpecialFastDecisions()).toEqual({ '2026-12-24': 'normal' });
    liftDeclinedSpecialFast('2026-12-24');
    expect(loadSpecialFastDecisions()).toEqual({ '2026-12-24': 'fasting' });
    vi.unstubAllGlobals();
  });
});
