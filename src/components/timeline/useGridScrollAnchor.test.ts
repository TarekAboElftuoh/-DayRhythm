import { describe, it, expect } from 'vitest';
import {
  MIN_SCROLL_COMPENSATION_PX,
  computeCenterAnchor,
  computeScrollAnchorDelta,
  computeTapAnchor,
  hasBlockingOverlay,
  shouldCompensateScroll,
} from './useGridScrollAnchor';

describe('useGridScrollAnchor pure math helpers', () => {
  const minToY = (m: number) => m * 1.2;
  const yToMin = (y: number) => y / 1.2;

  it('computeTapAnchor anchors to tapped minute and clientY for pointer taps', () => {
    const anchor = computeTapAnchor(120, 300, minToY, yToMin, { clientY: 480, detail: 1 });
    expect(anchor.clientY).toBe(480);
    expect(anchor.minute).toBeCloseTo((480 - 120) / 1.2, 4);
  });

  it('computeTapAnchor anchors to gap top when activated via keyboard (detail === 0)', () => {
    const anchor = computeTapAnchor(120, 300, minToY, yToMin, { clientY: 0, detail: 0 });
    expect(anchor.minute).toBe(300);
    expect(anchor.clientY).toBeCloseTo(120 + 300 * 1.2, 4);
  });

  it('computeScrollAnchorDelta computes exact scrollBy offset to keep anchored minute fixed', () => {
    // After expansion, minute 300 moved from y=360 to y=600 while columnTop stayed 120.
    // Target clientY was 480, so window must scroll down by (120 + 600) - 480 = 240px.
    expect(computeScrollAnchorDelta(120, 600, 480)).toBe(240);
    // After collapse, minute 300 moved up to y=360 while columnTop is 120; delta = (120 + 360) - 480 = 0.
    expect(computeScrollAnchorDelta(120, 360, 480)).toBe(0);
  });

  it('computeCenterAnchor anchors to screen center when inside grid bounds', () => {
    const anchor = computeCenterAnchor(-200, 1728, 800, yToMin);
    // vh/2 = 400 -> localY = 400 - (-200) = 600 (clamped inside [0, 1728])
    expect(anchor.clientY).toBe(400);
    expect(anchor.minute).toBeCloseTo(600 / 1.2, 4);
  });

  it('computeCenterAnchor clamps to grid top and bottom when screen center is outside', () => {
    const topClamped = computeCenterAnchor(500, 1728, 800, yToMin);
    expect(topClamped.minute).toBe(0);
    expect(topClamped.clientY).toBe(500);

    const bottomClamped = computeCenterAnchor(-1500, 1728, 800, yToMin);
    expect(bottomClamped.minute).toBeCloseTo(1728 / 1.2, 4);
    expect(bottomClamped.clientY).toBe(-1500 + 1728);
  });

  it('shouldCompensateScroll blocks jolts during open overlays, hidden columns, unchanged grid height, and subpixel jitter', () => {
    const valid = {
      delta: 120,
      columnHeightPx: 900,
      prevGridHeightPx: 1400,
      nextGridHeightPx: 1728,
      overlayOpen: false,
    };
    expect(shouldCompensateScroll(valid)).toBe(true);
    expect(shouldCompensateScroll({ ...valid, overlayOpen: true })).toBe(false);
    expect(shouldCompensateScroll({ ...valid, columnHeightPx: 0 })).toBe(false);
    expect(shouldCompensateScroll({ ...valid, nextGridHeightPx: 1400.4 })).toBe(false);
    expect(shouldCompensateScroll({ ...valid, delta: MIN_SCROLL_COMPENSATION_PX - 0.5 })).toBe(false);
    expect(shouldCompensateScroll({ ...valid, delta: -MIN_SCROLL_COMPENSATION_PX })).toBe(true);
  });

  it('hasBlockingOverlay detects active modal, menu, listbox, and open drawer selectors', () => {
    expect(hasBlockingOverlay(null)).toBe(false);
    expect(hasBlockingOverlay({ querySelector: () => null })).toBe(false);
    let capturedSelector = '';
    const open = hasBlockingOverlay({
      querySelector: (sel: string) => {
        capturedSelector = sel;
        return {} as Element;
      },
    });
    expect(open).toBe(true);
    expect(capturedSelector).toContain('[aria-modal="true"]');
    expect(capturedSelector).toContain('[role="listbox"]');
    expect(capturedSelector).toContain('[role="menu"]');
    expect(capturedSelector).toContain('[data-vaul-drawer][data-state="open"]');
  });
});
