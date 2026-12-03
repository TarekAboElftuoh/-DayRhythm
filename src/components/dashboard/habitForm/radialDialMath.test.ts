import { describe, expect, it } from 'vitest';
import { MAGNET, nearestMagnet, type Magnet } from './radialDialMath';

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
