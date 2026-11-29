import { describe, it, expect } from 'vitest';
import { buildGridStructure, MINUTES_PER_DAY, VISUAL_GAP_MIN_MIN } from './timeGridLayout';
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

  it('respects the minimum visual gap of 5 minutes', () => {
    expect(VISUAL_GAP_MIN_MIN).toBe(5);
    // 4-minute tail (1436–1440) is dropped; 5-minute tail (1435–1440) is kept.
    expect(gapsOf([locked(0, 1436)])).toEqual([]);
    expect(gapsOf([locked(0, 1435)])).toEqual([[1435, 1440]]);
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

  it('clamps an active task that runs past midnight at the day end', () => {
    // 23:40 + 120 min is clipped at 24:00, so the gap before it ends at 1420.
    expect(gapsOf([], [task('late', 1420, 120)])).toEqual([[0, 1420]]);
  });

  it('wraps a negative start into the previous day', () => {
    // -30 min is 23:30 of the previous day.
    expect(gapsOf([], [task('prev', -30, 30)])).toEqual([[0, 1410]]);
  });
});
