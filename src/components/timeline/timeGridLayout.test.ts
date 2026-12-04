import { describe, it, expect } from 'vitest';
import {
  buildGridStructure,
  buildSpans,
  computeDragDisplacement,
  PRAYER_ANCHOR_PX,
  SUHOOR_ANCHOR_PX,
  MIN_VISIBLE_GAP_MIN,
  MINUTES_PER_DAY,
} from './timeGridLayout';
import { createDayYMapper } from './dayYMapper';
import { assignColumns, DOCKED_PILL_PX, splitSystemSlices } from './timelineColumns';
import {
  clampRangeToLockedMinutes,
  clampVisualSliceToLocked,
  resolveMoveClamped,
} from './timelineCollision';
import { resolveResizeClamped } from '../../engines/rhythm/resizeClamp';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';

const locked = (startMin: number, endMin: number): DayTimelineLockedBlock =>
  ({ id: `lock-${startMin}`, titleAr: 'مقفل', emoji: '🔒', startMin, endMin, durationMin: endMin - startMin }) as unknown as DayTimelineLockedBlock;

const task = (id: string, startMin: number, durationMin: number): DayTimelinePlacedItem =>
  ({ id, sourceId: `task-${id}`, title: 'مهمة', emoji: '📌', startMin, durationMin, endMin: startMin + durationMin }) as unknown as DayTimelinePlacedItem;

/** Hydration reminder: classified as background, so it must not carve a gap. */
const background = (id: string, startMin: number, durationMin: number): DayTimelinePlacedItem =>
  ({ id, sourceId: `water-${id}`, title: 'وقت', emoji: '💧', startMin, durationMin, endMin: startMin + durationMin }) as unknown as DayTimelinePlacedItem;

const gapsOf = (hardLocked: DayTimelineLockedBlock[], placed: DayTimelinePlacedItem[] = []) =>
  buildGridStructure(hardLocked, placed, {}).gaps.map((g) => [g.startMin, g.endMin]);

describe('buildGridStructure (visual free gaps)', () => {
  it('an empty day is one full-length gap', () => {
    expect(gapsOf([])).toEqual([[0, MINUTES_PER_DAY]]);
  });

  it('never renders a gap shorter than 10 minutes', () => {
    expect(MIN_VISIBLE_GAP_MIN).toBe(10);
    // 9-minute tail is dropped; 10-minute tail is kept.
    expect(gapsOf([locked(0, 1431)])).toEqual([]);
    expect(gapsOf([locked(0, 1430)])).toEqual([[1430, 1440]]);
    // 4-minute hole between two blockers is dropped.
    expect(gapsOf([locked(100, 200), locked(204, 400)])).toEqual([
      [0, 100],
      [400, 1440],
    ]);
  });

  it('ignores non-blocking (background) events', () => {
    expect(gapsOf([], [background('w1', 600, 60)])).toEqual([[0, MINUTES_PER_DAY]]);
  });

  it('a regular active task does carve a gap', () => {
    expect(gapsOf([], [task('t1', 600, 60)])).toEqual([
      [0, 600],
      [660, MINUTES_PER_DAY],
    ]);
  });

  it('handles a locked block that crosses midnight (wraps to the start of the day)', () => {
    // 23:00 → 01:00 occupies [1380,1440) and [0,60).
    expect(gapsOf([locked(1380, 1500)])).toEqual([[60, 1380]]);
  });

  it('includes post-midnight tails [0, e - 1440) for active tasks crossing midnight', () => {
    // 23:40 + 120 min occupies [1420, 1440) and [0, 100), leaving [100, 1420).
    expect(gapsOf([], [task('late', 1420, 120)])).toEqual([[100, 1420]]);
  });

  it('wraps a negative start into the previous day', () => {
    // -30 min is 23:30 of the previous day.
    expect(gapsOf([], [task('prev', -30, 30)])).toEqual([[0, 1410]]);
  });

  it('clamps 0-min dayTask visual span against locked prayers', () => {
    const dt = {
      id: 'placed_daytask_d1',
      sourceId: 'd1',
      title: 'مكالمة',
      emoji: '📞',
      startMin: 715,
      endMin: 715,
      durationMin: 0,
      dayTaskId: 'd1',
    } as unknown as DayTimelinePlacedItem;
    const dhuhr = locked(720, 745);
    const res = buildGridStructure([dhuhr], [dt], {});
    expect(res.gaps).toEqual([
      { startMin: 0, endMin: 715, durationMin: 715, label: '' },
      { startMin: 745, endMin: 1440, durationMin: 695, label: '' },
    ]);
    expect(res.pills).toContainEqual({ start: 715, end: 720 });
  });
});

describe('createDayYMapper boundary clamping', () => {
  it('clamps start = Math.max(p.start, cursor) instead of dropping overlapping PxSpan', () => {
    const sleep = { ...locked(0, 301), kind: 'sleep' } as DayTimelineLockedBlock;
    const mapper = createDayYMapper([sleep], 1, 100, [{ start: 300, end: 420, pxPerMin: 0.2 }]);
    // [301, 420) must use the compressed 0.2 px/min span (~23.8px), not 1 px/min (119px).
    expect(mapper.minToY(420) - mapper.minToY(301)).toBeCloseTo((420 - 301) * 0.2, 4);
  });
});

describe('assignColumns and splitSystemSlices', () => {
  it('enforces >= 18px visual height for overlapping 5-15 min blocks in side-by-side lanes', () => {
    const slots = assignColumns([
      { key: 'a', topPx: 100, heightPx: 6 },
      { key: 'b', topPx: 112, heightPx: 8 },
    ]);
    expect(slots.get('a')?.cols).toBe(2);
    expect(slots.get('b')?.cols).toBe(2);
    expect(slots.get('a')?.col).not.toBe(slots.get('b')?.col);
  });

  it('docks only into eligible >=44px hosts and staggers sibling relTopPx by >= DOCKED_PILL_PX + 2', () => {
    const hosts = [
      { key: 'h-tall', startMin: 600, endMin: 720, topPx: 0, heightPx: 90 },
      { key: 'h-short', startMin: 800, endMin: 830, topPx: 200, heightPx: 32 },
      { key: 'h-lane', startMin: 900, endMin: 980, topPx: 300, heightPx: 80 },
    ];
    const sys = [
      { key: 's1', startMin: 610, endMin: 610, topPx: 10, heightPx: 1 },
      { key: 's2', startMin: 612, endMin: 612, topPx: 12, heightPx: 1 },
      { key: 's3', startMin: 810, endMin: 810, topPx: 210, heightPx: 1 },
      { key: 's4', startMin: 910, endMin: 910, topPx: 310, heightPx: 1 },
    ];
    const eligible = new Set(['h-tall', 'h-short']);
    const { pooled, docked } = splitSystemSlices(sys, hosts, eligible);
    expect(pooled.map((s) => s.key)).toEqual(['s3', 's4']);
    const tallDocked = docked.get('h-tall') ?? [];
    expect(tallDocked).toHaveLength(2);
    expect(tallDocked[1].relTopPx - tallDocked[0].relTopPx).toBeGreaterThanOrEqual(DOCKED_PILL_PX + 2);
  });
});

describe('timelineCollision exact-minute locked clamping', () => {
  it('stops a resize on the exact minute of the next wall', () => {
    const res = resolveResizeClamped(600, 60, 30, [{ start: 648, end: 675 }], 5);
    expect(res).toEqual({ durationMin: 48, skippedLocked: true, wall: { start: 648, end: 675 } });
  });

  it('pushes minTopPx when a locked block partially overlaps sliceStartMin', () => {
    const shifted = clampVisualSliceToLocked(
      710,
      740,
      710,
      30,
      [{ startMin: 700, endMin: 720, topPx: 700, bottomPx: 720 }],
      1440
    );
    expect(shifted).toEqual({ topPx: 720, heightPx: 30 });

    const sandwiched = clampVisualSliceToLocked(
      710,
      745,
      710,
      35,
      [
        { startMin: 700, endMin: 720, topPx: 700, bottomPx: 720 },
        { startMin: 740, endMin: 760, topPx: 740, bottomPx: 760 },
      ],
      1440
    );
    expect(sandwiched).toEqual({ topPx: 720, heightPx: 20 });
  });

  it('clamps drag preview minute range against locked intervals', () => {
    expect(clampRangeToLockedMinutes(710, 740, [{ start: 720, end: 745 }])).toEqual({
      startMin: 710,
      endMin: 720,
    });
  });

  it('holds at locked boundary within overshoot before jumping across', () => {
    const dhuhr = [{ start: 720, end: 725 }];
    // 5-min block held at 715 while overshooting <= 15 min past boundary (715 + 15 = 730)
    const held = resolveMoveClamped(726, 5, 600, dhuhr, 5, 715, 15);
    expect(held).toEqual({
      startMin: 715,
      skippedLocked: false,
      clampedAtBoundary: true,
      blockingLocked: { start: 720, end: 725 },
    });
    // Past overshoot (> 730), jumps cleanly across the prayer block
    const jumped = resolveMoveClamped(732, 5, 600, dhuhr, 5, 715, 15);
    expect(jumped).toEqual({
      startMin: 730,
      skippedLocked: true,
      clampedAtBoundary: false,
    });
  });
});

const anchor = (id: string, kind: string, startMin: number, endMin: number) =>
  ({ ...locked(startMin, endMin), id, kind }) as unknown as DayTimelineLockedBlock;
const fajr = anchor('locked_prayer_fajr', 'prayer', 280, 325);
const mapperFor = (blocks: DayTimelineLockedBlock[], placed: DayTimelinePlacedItem[] = []) => {
  const structure = buildGridStructure(blocks, placed, {});
  const y = createDayYMapper(blocks, 64 / 60, undefined, buildSpans(structure, null, 0, 1, 800));
  return { structure, height: (a: number, b: number) => y.minToY(b) - y.minToY(a) };
};

describe('compact anchor heights', () => {
  it('draws sleep slices at 44px, Suhoor (ending at Fajr) and prayers as slim ribbons', () => {
    const { structure, height } = mapperFor([
      anchor('locked_seasonal_sleep', 'sleep', 1320, 1440 + 240),
      anchor('locked_suhoor', 'suhoor', 240, 285),
      fajr,
    ]);
    expect(height(0, 240)).toBeCloseTo(44, 4);
    expect(height(1320, 1440)).toBeCloseTo(44, 4);
    expect(height(240, 280)).toBeCloseTo(SUHOOR_ANCHOR_PX, 4);
    expect(height(280, 325)).toBeCloseTo(PRAYER_ANCHOR_PX, 4);
    expect(structure.anchors.find((a) => a.id === 'locked_suhoor')?.end).toBe(280);
  });
});

describe('<10m gap absorption before Fajr', () => {
  const sleep = anchor('locked_seasonal_sleep', 'sleep', 1320, 1440 + 240);
  const wake = (durationMin: number) => ({ ...task('w', 240, durationMin), title: 'استيقاظ الصباح' });

  it('stretches a wake item up to Fajr', () => {
    expect(mapperFor([sleep, fajr], [wake(33)]).structure.displayEnds).toEqual({ w: 280 });
  });

  it('squeezes the empty hole between sleep and Fajr', () => {
    const { height } = mapperFor([anchor('locked_seasonal_sleep', 'sleep', 1320, 1440 + 273), fajr]);
    expect(height(273, 280)).toBeLessThan(0.1);
  });

  it('leaves a 10m gap alone', () => {
    const { structure } = mapperFor([sleep, fajr], [wake(30)]);
    expect(structure.displayEnds).toEqual({});
    expect(structure.absorbed).toEqual([]);
  });
});

describe('computeDragDisplacement', () => {
  const moves = (placed: DayTimelinePlacedItem[], blocks: DayTimelineLockedBlock[] = []) =>
    computeDragDisplacement('drag', 600, 60, placed, blocks).map((d) => [d.item.id, d.startMin]);

  it('cascades colliding siblings and jumps over locked anchors', () => {
    expect(moves([task('a', 630, 30), task('b', 660, 30), task('far', 900, 30)], [locked(690, 720)])).toEqual([
      ['a', 660],
      ['b', 720],
    ]);
  });

  it('leaves completed and non-colliding items in place', () => {
    expect(moves([{ ...task('done', 630, 30), completed: true }, task('free', 660, 30)])).toEqual([]);
  });
});
