import { describe, expect, it } from 'vitest';
import { collapseGapSystemSlices } from './useTimeGridSlices';

const bg = (id: string, title: string, startMin: number, topPx: number) => ({
  key: `bg-${id}`,
  startMin,
  endMin: startMin + 15,
  topPx,
  heightPx: 20,
  data: { id, title },
});

const gap = (startMin: number, endMin: number, topPx: number, heightPx: number, folded = false) => ({
  key: `gap-${startMin}-${endMin}`,
  startMin,
  endMin,
  topPx,
  heightPx,
  data: { folded },
});

describe('collapseGapSystemSlices', () => {
  it('keeps sunlight visible in tight mobile unfolded gaps where zoom height < 42px', () => {
    const sun = bg('sunlight_evening', 'الشمس الحمراء', 1020, 500);
    const tightMobileGap = gap(1015, 1053, 495, 38, false);
    const res = collapseGapSystemSlices([sun], [tightMobileGap], []);

    expect(res.visibleBgSlices.map((s) => s.data.id)).toEqual(['sunlight_evening']);
    expect(res.gapSystemCounts.size).toBe(0);
  });

  it('collapses water/med micro-items in tight gaps while keeping sunlight visible', () => {
    const sun = bg('sunlight_morning', 'ضوء الشروق', 400, 100);
    const water = bg('water_cup_1', 'كوب ماء 1', 420, 120);
    const tightMobileGap = gap(390, 440, 90, 50, false);
    const res = collapseGapSystemSlices([sun, water], [tightMobileGap], []);

    expect(res.visibleBgSlices.map((s) => s.data.id)).toEqual(['sunlight_morning']);
    expect(res.gapSystemCounts.get('gap-390-440')).toBe(1);
  });

  it('still collapses sunlight inside folded past gaps', () => {
    const sun = bg('sunlight_morning', 'ضوء الشروق', 400, 100);
    const foldedPastGap = gap(390, 440, 95, 12, true);
    const res = collapseGapSystemSlices([sun], [foldedPastGap], []);

    expect(res.visibleBgSlices).toEqual([]);
    expect(res.gapSystemCounts.get('gap-390-440')).toBe(1);
  });
});
