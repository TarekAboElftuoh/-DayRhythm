import { describe, it, expect } from 'vitest';
import { buildGridStructure, buildSpans, PRAYER_ANCHOR_PX, SUHOOR_ANCHOR_PX } from './timeGridLayout';
import { createDayYMapper } from './dayYMapper';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';

const locked = (startMin: number, endMin: number): DayTimelineLockedBlock =>
  ({ id: `lock-${startMin}`, titleAr: 'مقفل', emoji: '🔒', startMin, endMin, durationMin: endMin - startMin }) as unknown as DayTimelineLockedBlock;

const task = (id: string, startMin: number, durationMin: number): DayTimelinePlacedItem =>
  ({ id, sourceId: `task-${id}`, title: 'مهمة', emoji: '📌', startMin, durationMin, endMin: startMin + durationMin }) as unknown as DayTimelinePlacedItem;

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
