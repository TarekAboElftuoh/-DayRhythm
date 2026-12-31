import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMPLETION_HOLD_MS } from '../../hooks/useCompletionHold';
import {
  CHECK_FADE_DURATION_S,
  INK_EASE,
  INK_STROKE_DELAY_S,
  INK_STROKE_DURATION_S,
  isMultilineHeight,
} from './CompletionInk';

const SRC_ROOT = path.resolve(import.meta.dirname, '../..');

describe('P8 completion ink stroke', () => {
  it('fits check cross-fade and right-to-left ink stroke inside the 320ms completion hold', () => {
    expect(CHECK_FADE_DURATION_S).toBe(0.12);
    expect(INK_STROKE_DURATION_S).toBe(0.18);
    expect(INK_EASE).toEqual([0.22, 1, 0.36, 1]);
    expect((INK_STROKE_DELAY_S + INK_STROKE_DURATION_S) * 1000).toBeLessThanOrEqual(COMPLETION_HOLD_MS);
  });

  it('distinguishes single-line from wrapped multi-line title heights', () => {
    expect(isMultilineHeight(24, 24)).toBe(false);
    expect(isMultilineHeight(28, 24)).toBe(false);
    expect(isMultilineHeight(48, 24)).toBe(true);
    expect(isMultilineHeight(60, 30)).toBe(true);
    expect(isMultilineHeight(24, Number.NaN)).toBe(false);
    expect(isMultilineHeight(48, 0)).toBe(true);
  });

  it('wires stacked icon cross-fade and ink stroke into HabitRow and TaskCard without spring remounts', () => {
    const inkSrc = fs.readFileSync(path.join(SRC_ROOT, 'components/ui/CompletionInk.tsx'), 'utf8');
    const habitSrc = fs.readFileSync(path.join(SRC_ROOT, 'components/dashboard/HabitRow.tsx'), 'utf8');
    const taskSrc = fs.readFileSync(path.join(SRC_ROOT, 'components/tasks/TaskCard.tsx'), 'utf8');

    expect(inkSrc).toContain('originX: 1');
    expect(inkSrc).toContain('origin-right');
    expect(inkSrc).toContain('useReducedMotion');
    expect(inkSrc).toContain('ResizeObserver');

    for (const src of [habitSrc, taskSrc]) {
      expect(src).toContain('CompletionCheckIcon');
      expect(src).toContain('InkStrikeTitle');
      expect(src).not.toContain('stiffness: 700');
      expect(src).not.toContain('key={String(');
    }

    // Both rows wrap: a cut name cannot be read on touch.
    expect(habitSrc).toContain('multilineCapable');
    expect(taskSrc).toContain('multilineCapable');
  });
});
