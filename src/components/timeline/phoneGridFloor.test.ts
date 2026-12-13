import { describe, expect, it } from 'vitest';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { buildGridStructure, PILL_MIN_PX } from './timeGridLayout';

const event = (id: string, startMin: number, durationMin: number) =>
  ({ id, sourceId: id, title: id, kind: 'event', startMin, durationMin, endMin: startMin + durationMin }) as DayTimelinePlacedItem;

describe('interactive grid floor', () => {
  it('raises 35-minute blocks to 44px at both compact scales', () => {
    const placed = [event('walk', 600, 35)];
    const phone = buildGridStructure([], placed, {}, undefined, 1, 44, 45);
    expect(phone.pills).toEqual([{ start: 600, end: 635, pxPerMin: 44 / 35 }]);
    const desktop = buildGridStructure([], placed, {}, undefined, 1.2, 44, 45);
    expect(desktop.pills).toEqual(phone.pills);
    expect(PILL_MIN_PX).toBe(20);
  });
});
