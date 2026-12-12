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
    expect(medHtml).toContain('04:45 م');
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
    expect(compactMedHtml).toContain('04:45 م');
  });
});
