import { describe, expect, it } from 'vitest';
import type { FreeWindow } from '../../types/dayrhythm';
import { freeGapLabel } from './timeGridLayout';
import { resolveExpandedGapSelection } from './FreeGapSlot';

const activeGap: FreeWindow = { startMin: 600, endMin: 780, durationMin: 180, label: '' };

describe('active expanded empty period remaining duration (6c)', () => {
  it('shows only the 30-minute remaining duration instead of full 3h period', () => {
    expect(freeGapLabel(activeGap, 'ar', 750)).toBe('30 د متاحة');
    expect(freeGapLabel(activeGap, 'en', 750)).toBe('30m free');

    const kb = resolveExpandedGapSelection(activeGap, 360, 0, true, 750);
    expect(kb.startMin).toBe(750);
    expect(kb.durationMin).toBe(30);
  });

  it('shrinks remaining duration on a later tap as time advances', () => {
    expect(freeGapLabel(activeGap, 'ar', 765)).toBe('15 د متاحة');
    const laterTap = resolveExpandedGapSelection(activeGap, 360, 100, false, 765);
    expect(laterTap.startMin).toBe(765);
    expect(laterTap.durationMin).toBe(15);
  });

  it('handles under 5 minutes remaining without snapping backwards into the past', () => {
    expect(freeGapLabel(activeGap, 'ar', 777)).toBe('3 د متاحة');
    const touch = resolveExpandedGapSelection(activeGap, 360, 355, false, 777);
    const kb = resolveExpandedGapSelection(activeGap, 360, 0, true, 777);
    expect(touch.startMin).toBe(777);
    expect(touch.durationMin).toBe(3);
    expect(kb.startMin).toBe(777);
    expect(kb.durationMin).toBe(3);
  });

  it('clamps touch taps above nowMin to remaining time while allowing taps after nowMin', () => {
    // Tapping in the elapsed top half of the active slot clamps to nowMin (750).
    const topTap = resolveExpandedGapSelection(activeGap, 360, 60, false, 750);
    expect(topTap.startMin).toBe(750);
    expect(topTap.durationMin).toBe(30);

    // Tapping near 765 (offsetY = 330/360 of 180m = +165m => 765) picks 765 with 15m left.
    const futurePartTap = resolveExpandedGapSelection(activeGap, 360, 330, false, 750);
    expect(futurePartTap.startMin).toBe(765);
    expect(futurePartTap.durationMin).toBe(15);
  });

  it('preserves full-period behavior for future (not-yet-started) periods on touch and keyboard', () => {
    expect(freeGapLabel(activeGap, 'ar', 500)).toBe('3 س متاحة');
    expect(freeGapLabel(activeGap, 'ar', undefined)).toBe('3 س متاحة');

    const futureKb = resolveExpandedGapSelection(activeGap, 360, 0, true, 500);
    expect(futureKb.startMin).toBe(600);
    expect(futureKb.durationMin).toBe(180);

    const futureMidTap = resolveExpandedGapSelection(activeGap, 360, 180, false, 500);
    expect(futureMidTap.startMin).toBe(690);
    expect(futureMidTap.durationMin).toBe(90);
  });
});
