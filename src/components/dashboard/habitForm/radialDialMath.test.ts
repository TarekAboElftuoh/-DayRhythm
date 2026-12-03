import { describe, expect, it } from 'vitest';
import { EDGE_RELEASE, edgeKey, MAGNET, nearestEdge, nearestMagnet, type DialEdge, type Magnet } from './radialDialMath';

const magnets: Magnet[] = [
  { key: 'after-dhuhr', min: 720 },
  { key: 'before-sleep', min: 1438 },
];

describe('nearestMagnet', () => {
  it('snaps only within 5 minutes', () => {
    expect(MAGNET).toBe(5);
    expect(nearestMagnet(715, magnets)?.key).toBe('after-dhuhr');
    expect(nearestMagnet(725, magnets)?.key).toBe('after-dhuhr');
    expect(nearestMagnet(714, magnets)).toBeNull();
    expect(nearestMagnet(705, magnets)).toBeNull();
  });

  it('wraps across midnight', () => {
    expect(nearestMagnet(2, magnets)?.key).toBe('before-sleep');
    expect(nearestMagnet(4, magnets)).toBeNull();
  });
});

describe('nearestEdge', () => {
  const edges: DialEdge[] = [
    { period: 'dhuhr', edge: 'before', min: 715 },
    { period: 'dhuhr', edge: 'after', min: 740 },
    { period: 'isha', edge: 'after', min: 1438 },
  ];
  const at = (start: number, held: string | null = null, duration = 30) => {
    const e = nearestEdge(start, duration, edges, held);
    return e ? edgeKey(e) : null;
  };

  it('snaps "before" by the habit end and "after" by its start', () => {
    expect(at(685)).toBe('dhuhr:before');
    expect(at(715)).toBeNull();
    expect(at(740)).toBe('dhuhr:after');
  });

  it('snaps within 5 minutes and releases only beyond 8', () => {
    expect(EDGE_RELEASE).toBe(8);
    expect(at(745)).toBe('dhuhr:after');
    expect(at(746)).toBeNull();
    expect(at(748, 'dhuhr:after')).toBe('dhuhr:after');
    expect(at(749, 'dhuhr:after')).toBeNull();
  });

  it('wraps across midnight', () => {
    expect(at(2)).toBe('isha:after');
  });
});
