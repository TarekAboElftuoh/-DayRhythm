import { describe, it, expect } from 'vitest';
import { resolveMoveClamped } from './timelineCollision';
import { resolveResizeClamped } from '../../engines/rhythm/resizeClamp';
import {
  buildGridStructure,
  buildSpans,
  COMPACT_ZOOM_PC,
  COMPACT_ZOOM_PHONE,
  computeDragDisplacement,
  compactRange,
  freeGapLabel,
  freeLabelOffset,
  FOLDED_GAP_PX,
  GRID_PX_PER_MIN,
  OPEN_GAP_MIN_PX,
  PRAYER_ANCHOR_PX,
} from './timeGridLayout';
import { createDayYMapper } from './dayYMapper';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';

const block = (id: string, kind: string, startMin: number, endMin: number) =>
  ({ id, kind, titleAr: 'مقفل', emoji: '🔒', startMin, endMin, durationMin: endMin - startMin }) as unknown as DayTimelineLockedBlock;

describe('move clamping against off-grid anchors', () => {
  const prayer = [{ start: 718, end: 747 }];

  it('stays on the 5-min grid or touches the exact edge, always outside the anchor', () => {
    for (const dur of [5, 15, 30]) {
      for (let raw = 600; raw <= 860; raw += 1) {
        for (const overshoot of [0, 15]) {
          const { startMin } = resolveMoveClamped(raw, dur, 600, prayer, 5, 600, overshoot);
          expect(startMin % 5 === 0 || startMin + dur === 718 || startMin === 747).toBe(true);
          expect(startMin + dur <= 718 || startMin >= 747).toBe(true);
        }
      }
    }
  });

  it('fills a gap that holds no on-grid start, and reports noSlot only when nothing fits', () => {
    const exact = [{ start: 0, end: 718 }, { start: 748, end: 1440 }];
    expect(resolveMoveClamped(720, 30, 720, exact).startMin).toBe(718);
    const tight = [{ start: 0, end: 718 }, { start: 747, end: 1440 }];
    expect(resolveMoveClamped(720, 30, 720, tight).noSlot).toBe(true);
  });
});

describe('proportional layout and past-gap folding', () => {
  const blocks = [
    block('locked_seasonal_sleep', 'sleep', 1320, 1440 + 300),
    ...[300, 720, 930, 1100, 1200].map((s, i) => block(`locked_prayer_${i}`, 'prayer', s, s + 30)),
  ];
  const layout = (nowMin?: number) => {
    const structure = buildGridStructure(blocks, [], {}, nowMin);
    const y = createDayYMapper(blocks, GRID_PX_PER_MIN, undefined, buildSpans(structure, null, 0, 1, 800));
    const height = (a: number, b: number) => y.minToY(b) - y.minToY(a);
    return { structure, height, total: y.gridHeightPx };
  };

  it('free time dominates and fixed blocks stay compact', () => {
    const { structure, height, total } = layout();
    const free = structure.gaps.reduce((sum, g) => sum + height(g.startMin, g.endMin), 0);
    expect(free / total).toBeGreaterThan(0.7);
    expect((total - free) / total).toBeLessThan(0.18);
  });

  it('folds only gaps that already ended', () => {
    const { structure, height } = layout(800);
    expect(structure.gaps.filter((g) => g.folded).map((g) => g.endMin)).toEqual([720]);
    expect(height(330, 720)).toBeCloseTo(FOLDED_GAP_PX, 4);
    expect(height(750, 930)).toBeCloseTo(180 * GRID_PX_PER_MIN, 4);
  });
});

describe('drag boundaries around protected prayers', () => {
  it('resize stops on the exact minute of an off-grid prayer', () => {
    for (let raw = 5; raw <= 240; raw += 1) {
      const { durationMin } = resolveResizeClamped(660, raw, 30, [{ start: 718, end: 747 }]);
      expect(durationMin % 5 === 0 || 660 + durationMin === 718).toBe(true);
      expect(660 + durationMin).toBeLessThanOrEqual(718);
    }
  });

  it('displaced siblings land on the exact minute the prayer ends', () => {
    const sibling = { id: 'a', sourceId: 'task-a', title: 'مهمة', startMin: 690, durationMin: 20, endMin: 710 } as unknown as DayTimelinePlacedItem;
    const [moved] = computeDragDisplacement('drag', 660, 45, [sibling], [block('p', 'prayer', 718, 747)]);
    expect(moved?.startMin).toBe(747);
  });
});

describe('free-window cards', () => {
  const gap = { startMin: 600, endMin: 760 };

  it('labels the whole window, or only what is left of the active one', () => {
    expect(freeGapLabel(gap, 'ar')).toBe('2 س 40 د متاحة');
    expect(freeGapLabel(gap, 'ar', 700)).toBe('1 س متاحة');
    expect(freeGapLabel(gap, 'ar', 760)).toBe('2 س 40 د متاحة');
    expect(freeGapLabel(gap, 'en')).toBe('2h 40m free');
  });

  it('pushes the label below overlay pills and keeps it otherwise', () => {
    expect(freeLabelOffset(0, [2, 200], 20, 52)).toBe(24);
    expect(freeLabelOffset(0, [30, 2], 20, 52)).toBe(52);
    expect(freeLabelOffset(0, [200, -40], 20, 52)).toBe(0);
  });

  it('shares one period label across a ribbon range', () => {
    expect(compactRange('04:58 ص', '05:43 ص')).toBe('04:58 – 05:43 ص');
    expect(compactRange('11:44 ص', '12:14 م')).toBe('11:44 ص – 12:14 م');
  });

  it('folds a gap the minute it ends, never one still running', () => {
    const blocks = [block('p', 'prayer', 720, 750)];
    const foldedAt = (now: number) => buildGridStructure(blocks, [], {}, now).gaps.filter((g) => g.folded).length;
    expect(foldedAt(719)).toBe(0);
    expect(foldedAt(720)).toBe(1);
  });
});

describe('compact grid zoom and fixed anchor invariants', () => {
  const blocks = [
    block('locked_seasonal_sleep', 'sleep', 1320, 1440 + 300),
    ...[300, 720, 930, 1100, 1200].map((s, i) => block(`locked_prayer_${i}`, 'prayer', s, s + 30)),
  ];

  const makeMapper = (zoom: number, nowMin?: number, focus: { startMin: number; endMin: number; durationMin: number; label: string } | null = null, customBlocks = blocks) => {
    const wakePx = GRID_PX_PER_MIN * zoom;
    const structure = buildGridStructure(customBlocks, [], {}, nowMin, wakePx);
    const y = createDayYMapper(customBlocks, wakePx, undefined, buildSpans(structure, focus, focus ? 1 : 0, zoom, 800));
    return { structure, y };
  };

  it('compact height is strictly shorter than full expanded height', () => {
    const phone = makeMapper(COMPACT_ZOOM_PHONE);
    const pc = makeMapper(COMPACT_ZOOM_PC);
    const full = makeMapper(1);
    expect(phone.y.gridHeightPx).toBeLessThan(pc.y.gridHeightPx);
    expect(pc.y.gridHeightPx).toBeLessThan(full.y.gridHeightPx);
  });

  it('every 5-min mark survives minToY -> yToMin round-trip in compact mode', () => {
    for (const zoom of [COMPACT_ZOOM_PHONE, COMPACT_ZOOM_PC]) {
      const { y } = makeMapper(zoom, 800);
      for (let m = 0; m <= 1440; m += 5) {
        expect(y.yToMin(y.minToY(m))).toBeCloseTo(m, 4);
      }
    }
  });

  it('long gaps expand to at least GRID_PX_PER_MIN (2px/min)', () => {
    const focus = { startMin: 330, endMin: 720, durationMin: 390, label: '' };
    const { y } = makeMapper(COMPACT_ZOOM_PHONE, undefined, focus);
    const height = y.minToY(focus.endMin) - y.minToY(focus.startMin);
    expect(height / focus.durationMin).toBeGreaterThanOrEqual(GRID_PX_PER_MIN - 1e-6);
  });

  it('keeps folded and open gaps tappable at both compact scales', () => {
    const tightBlocks = [
      block('locked_prayer_1', 'prayer', 300, 330),
      block('locked_prayer_2', 'prayer', 340, 370), // 10-min past gap [330, 340)
      block('locked_prayer_3', 'prayer', 800, 830),
      block('locked_prayer_4', 'prayer', 840, 870), // 10-min open gap [830, 840)
    ];
    expect(FOLDED_GAP_PX).toBeGreaterThanOrEqual(44);
    expect(OPEN_GAP_MIN_PX).toBeGreaterThanOrEqual(44);
    const { y } = makeMapper(COMPACT_ZOOM_PHONE, 500, null, tightBlocks);
    expect(y.minToY(340) - y.minToY(330)).toBeCloseTo(FOLDED_GAP_PX, 4);
    expect(y.minToY(840) - y.minToY(830)).toBeGreaterThanOrEqual(OPEN_GAP_MIN_PX - 1e-6);
    const desktop = makeMapper(COMPACT_ZOOM_PC, 500, null, tightBlocks).y;
    expect(desktop.minToY(340) - desktop.minToY(330)).toBeGreaterThanOrEqual(44 - 1e-6);
    expect(desktop.minToY(840) - desktop.minToY(830)).toBeGreaterThanOrEqual(44 - 1e-6);
  });

  it('keeps prayer heights unchanged across compact and full zoom', () => {
    const phone = makeMapper(COMPACT_ZOOM_PHONE);
    const full = makeMapper(1);
    for (const s of [300, 720, 930, 1100, 1200]) {
      expect(phone.y.minToY(s + 30) - phone.y.minToY(s)).toBeCloseTo(PRAYER_ANCHOR_PX, 4);
      expect(full.y.minToY(s + 30) - full.y.minToY(s)).toBeCloseTo(PRAYER_ANCHOR_PX, 4);
    }
  });
});
