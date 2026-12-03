import { describe, expect, it } from 'vitest';
import { cupViewCount, emptyHydrationDay, toggleCupInDay, withCupIds } from './hydrationDays';

const day = (logged: number, target: number) =>
  withCupIds(emptyHydrationDay('2026-12-03', 'الخميس', target), Array.from({ length: logged }, (_, i) => `w${i}`), target);

describe('cup view', () => {
  it('draws the target when fewer cups are logged', () => {
    expect(cupViewCount(9, day(3, 9).slots)).toBe(9);
  });

  it('draws every logged cup past a lowered target (11/9)', () => {
    // The plan lowered to 9 while the stored day still holds 11 cups.
    expect(cupViewCount(9, day(11, 13).slots)).toBe(11);
  });

  it('shrinks back to the target once the extra cups are unticked', () => {
    let d = day(11, 9);
    d = toggleCupInDay(d, 10, 'x');
    d = toggleCupInDay(d, 9, 'y');
    expect(d.cupsLogged).toBe(9);
    expect(cupViewCount(9, d.slots)).toBe(9);
  });
});
