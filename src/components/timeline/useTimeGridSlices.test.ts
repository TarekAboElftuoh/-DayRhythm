import { describe, expect, it } from 'vitest';
import { collapseGapSystemSlices, isExpiredGridSystemItem } from './useTimeGridSlices';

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

describe('isExpiredGridSystemItem', () => {
  it('hides point and interval system items at exact expiry minute, not before', () => {
    const water = { id: 'water_cup_1', title: 'كوب ماء 1', startMin: 600, endMin: 600 };
    const sun = { id: 'sunlight_morning', title: 'ضوء الشروق', startMin: 400, endMin: 415 };

    expect(isExpiredGridSystemItem(water, 599.9)).toBe(false);
    expect(isExpiredGridSystemItem(water, 600)).toBe(true);
    expect(isExpiredGridSystemItem(sun, 414.9)).toBe(false);
    expect(isExpiredGridSystemItem(sun, 415)).toBe(true);
  });

  it('keeps untaken medication doses visible past due minute until all doses are logged', () => {
    const untaken = {
      id: 'med_vitd_600',
      title: 'فيتامين د',
      startMin: 600,
      endMin: 600,
      med: { id: 'vitd', doses: [{ key: '10:00', taken: false }] },
    };
    const partial = {
      ...untaken,
      med: { id: 'vitd', doses: [{ key: '10:00', taken: true }, { key: '10:00#2', taken: false }] },
    };
    const allTaken = {
      ...untaken,
      med: { id: 'vitd', doses: [{ key: '10:00', taken: true }] },
    };

    expect(isExpiredGridSystemItem(untaken, 720)).toBe(false);
    expect(isExpiredGridSystemItem(partial, 720)).toBe(false);
    expect(isExpiredGridSystemItem(allTaken, 720)).toBe(true);
    expect(isExpiredGridSystemItem(allTaken, 595)).toBe(false);
  });

  it('never hides items on tomorrow view (nowMinutes === null) and handles midnight rollover', () => {
    const water = { id: 'water_cup_1', title: 'كوب ماء 1', startMin: 600, endMin: 600 };
    const lateSpan = { id: 'system_late', title: 'موعد متأخر', startMin: 1430, endMin: 1450 };
    const endsAtMidnight = { id: 'system_midnight', title: 'قبل منتصف الليل', startMin: 1430, endMin: 1440 };
    const atZero = { id: 'water_cup_0', title: 'كوب 0', startMin: 0, endMin: 0 };

    expect(isExpiredGridSystemItem(water, null)).toBe(false);
    expect(isExpiredGridSystemItem(lateSpan, 1435)).toBe(false);
    expect(isExpiredGridSystemItem(endsAtMidnight, 1439)).toBe(false);
    expect(isExpiredGridSystemItem(endsAtMidnight, 1440)).toBe(false);
    expect(isExpiredGridSystemItem(atZero, 1440)).toBe(true);
  });

  it('keeps collapsed gap badge counts accurate after excluding expired items while preserving untaken meds', () => {
    const expiredWater = {
      ...bg('water_cup_1', 'كوب ماء 1', 400, 100),
      endMin: 400,
    };
    const untakenMed = {
      ...bg('med_a_410', 'دواء أ', 410, 110),
      endMin: 410,
      data: { id: 'med_a_410', title: 'دواء أ', med: { id: 'a', doses: [{ key: '06:50', taken: false }] } },
    };
    const remaining = [expiredWater, untakenMed].filter(
      (s) => !isExpiredGridSystemItem({ ...s.data, startMin: s.startMin, endMin: s.endMin }, 500)
    );
    const tightGap = gap(390, 440, 90, 30, true);
    const res = collapseGapSystemSlices(remaining, [tightGap], []);

    expect(res.gapSystemCounts.get('gap-390-440')).toBe(1);
    expect(res.visibleBgSlices).toEqual([]);
  });
});
