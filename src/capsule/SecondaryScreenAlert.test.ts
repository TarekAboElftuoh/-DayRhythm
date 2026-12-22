import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatEarliestSafeDose12h, SecondaryScreenAlert } from './SecondaryScreenAlert';

afterEach(() => vi.unstubAllGlobals());

describe('SecondaryScreenAlert earliestSafeDoseAtMs', () => {
  it('validates numeric timestamp and formats 12h Arabic time only for medications', () => {
    const morning = new Date(2026, 11, 12, 9, 5, 0, 0).getTime();
    const afternoon = new Date(2026, 11, 12, 14, 30, 0, 0).getTime();
    const midnight = new Date(2026, 11, 12, 0, 15, 0, 0).getTime();

    expect(formatEarliestSafeDose12h(morning, true)).toBe('09:05 ص');
    expect(formatEarliestSafeDose12h(afternoon, true)).toBe('02:30 م');
    expect(formatEarliestSafeDose12h(midnight, true)).toBe('12:15 ص');

    expect(formatEarliestSafeDose12h(morning, false)).toBeNull();
    expect(formatEarliestSafeDose12h(null, true)).toBeNull();
    expect(formatEarliestSafeDose12h(undefined, true)).toBeNull();
    expect(formatEarliestSafeDose12h(0, true)).toBeNull();
    expect(formatEarliestSafeDose12h(-1000, true)).toBeNull();
    expect(formatEarliestSafeDose12h(Number.NaN, true)).toBeNull();
    expect(formatEarliestSafeDose12h(9e15, true)).toBeNull();
  });

  it('renders calm RTL Arabic 12h line for medication alerts and omits when absent or non-medication', () => {
    const safeTs = new Date(2026, 11, 12, 16, 45, 0, 0).getTime();
    vi.stubGlobal('window', { location: { search: '' } });

    const medHtml = renderToStaticMarkup(
      React.createElement(SecondaryScreenAlert, {
        initialAlert: {
          emoji: '💊',
          title: 'دواء الضغط',
          isMedication: true,
          medicationId: 'med-1',
          earliestSafeDoseAtMs: safeTs,
        },
      }),
    );

    expect(medHtml).toContain('أقرب وقت آمن للجرعة التالية:');
    expect(medHtml).toContain('<bdi dir="ltr"');
    expect(medHtml).toContain('<bdi dir="ltr">04:45</bdi> م');
    expect(medHtml).not.toContain('backdrop-filter');
    expect(medHtml).not.toContain('backdrop-blur');

    const nonMedHtml = renderToStaticMarkup(
      React.createElement(SecondaryScreenAlert, {
        initialAlert: {
          emoji: '💧',
          title: 'شرب الماء',
          isHydration: true,
          isMedication: false,
          earliestSafeDoseAtMs: safeTs,
        },
      }),
    );
    expect(nonMedHtml).not.toContain('أقرب وقت آمن للجرعة التالية');

    const missingTsHtml = renderToStaticMarkup(
      React.createElement(SecondaryScreenAlert, {
        initialAlert: {
          emoji: '💊',
          title: 'دواء الضغط',
          isMedication: true,
          medicationId: 'med-1',
          earliestSafeDoseAtMs: 0,
        },
      }),
    );
    expect(missingTsHtml).not.toContain('أقرب وقت آمن للجرعة التالية');

    vi.stubGlobal('window', { location: { search: '?compact=1' } });
    const compactMedHtml = renderToStaticMarkup(
      React.createElement(SecondaryScreenAlert, {
        initialAlert: {
          emoji: '💊',
          title: 'دواء الضغط',
          isMedication: true,
          medicationId: 'med-1',
          earliestSafeDoseAtMs: safeTs,
        },
      }),
    );
    expect(compactMedHtml).toContain('أقرب وقت آمن للجرعة التالية:');
    expect(compactMedHtml).toContain('<bdi dir="ltr">04:45</bdi> م');
    expect(compactMedHtml).toContain('glass-elevated');
    expect(compactMedHtml).toContain('bg-[var(--bg-canvas)]');
    expect(compactMedHtml).not.toContain('background:#000000');
  });

  it('supports Sun theme backdrop and glass-elevated surface without inline black override', () => {
    vi.stubGlobal('window', { location: { search: '?compact=1&theme=sun' } });
    const sunHtml = renderToStaticMarkup(
      React.createElement(SecondaryScreenAlert, {
        initialAlert: {
          emoji: '🔔',
          title: 'اختبار التنبيه المتزامن',
          sourceLabel: 'إيقاع اليوم',
          time12h: '10:30 ص',
          theme: 'sun',
        },
      }),
    );
    expect(sunHtml).toContain('glass-elevated');
    expect(sunHtml).toContain('bg-[var(--bg-canvas)]');
    expect(sunHtml).not.toContain('background:#000000');
    expect(sunHtml).not.toContain('backdrop-filter');
    expect(sunHtml).not.toContain('backdrop-blur');
  });
});
