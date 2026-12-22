import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HeroDayRibbon } from './HeroDayRibbon';
import { RIBBON_MIN_SPAN, ribbonSegment } from './dayRibbonGeometry';
import type { PrayerTimeItem } from '../../types/dayrhythm';

const prayers = [315, 390, 714, 878, 1017, 1101].map((adhanMinutes, i) => ({
  id: `p${i}`, adhanMinutes, isObligatory: i !== 1,
})) as unknown as PrayerTimeItem[];

const render = (span: React.ComponentProps<typeof HeroDayRibbon>['span'], nowMinutes = 720) =>
  renderToStaticMarkup(React.createElement(HeroDayRibbon, { language: 'ar', nowMinutes, prayers, span }));

describe('HeroDayRibbon (F6 day ribbon)', () => {
  it('draws five prayer ticks and a now dot, right to left', () => {
    const html = render(null);
    expect(html).toContain('dir="rtl"');
    expect(html.match(/data-ribbon="prayer"/g)?.length).toBe(5);
    expect(html).toContain('data-ribbon="now"');
    expect(html).toContain('inset-inline-start:50%');
    expect(html).not.toContain('data-ribbon="event"');
  });

  it('keeps a coming event bright and unfilled', () => {
    const html = render({ startMin: 878, durationMin: 20, running: false });
    expect(html).toContain('data-ribbon="event"');
    expect(html).not.toContain('data-ribbon="fill"');
    expect(html).toContain('aria-valuenow="0"');
  });

  it('fills a running event from the right', () => {
    const html = render({ startMin: 690, durationMin: 60, running: true });
    expect(html).toContain('origin-right');
    expect(html).toContain('scaleX(0.5)');
    expect(html).toContain('aria-valuenow="50"');
  });

  it('splits at midnight and fills continuously across both pieces', () => {
    const span = { startMin: 1380, durationMin: 120, running: true };
    const before = ribbonSegment(span, 1410).pieces;
    expect(before.map((p) => p.fill)).toEqual([0.5, 0]);
    const after = ribbonSegment(span, 30).pieces;
    expect(after.map((p) => p.fill)).toEqual([1, 0.5]);
    expect(after[1].startPct).toBe(0);
  });

  it('keeps a point event visible inside the track', () => {
    const [piece, extra] = ribbonSegment({ startMin: 1439, durationMin: 0, running: false }, 0).pieces;
    expect(extra).toBeUndefined();
    expect(piece.widthPct).toBeCloseTo((RIBBON_MIN_SPAN / 1440) * 100);
    expect(piece.startPct + piece.widthPct).toBeCloseTo(100);
  });
});
