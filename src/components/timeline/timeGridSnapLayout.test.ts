import { describe, it, expect } from 'vitest';
import { resolveMoveClamped } from './timelineCollision';
import { buildGridStructure, buildSpans, FOLDED_GAP_PX, GRID_PX_PER_MIN } from './timeGridLayout';
import { createDayYMapper } from './dayYMapper';
import type { DayTimelineLockedBlock } from '../../engines/lifeRhythmEngine';

const block = (id: string, kind: string, startMin: number, endMin: number) =>
  ({ id, kind, titleAr: 'مقفل', emoji: '🔒', startMin, endMin, durationMin: endMin - startMin }) as unknown as DayTimelineLockedBlock;

describe('move clamping against off-grid anchors', () => {
  const prayer = [{ start: 718, end: 747 }];

  it('stays on the 5-min grid and outside the anchor for every pointer position', () => {
    for (const dur of [5, 15, 30]) {
      for (let raw = 600; raw <= 860; raw += 1) {
        for (const overshoot of [0, 15]) {
          const { startMin } = resolveMoveClamped(raw, dur, 600, prayer, 5, 600, overshoot);
          expect(startMin % 5).toBe(0);
          expect(startMin + dur <= 718 || startMin >= 747).toBe(true);
        }
      }
    }
  });

  it('reports noSlot when a gap is long enough but holds no on-grid start', () => {
    const tight = [{ start: 0, end: 718 }, { start: 748, end: 1440 }];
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
