import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OVERLAY_EXIT_MS, useExitLinger } from './useExitLinger';

const react = vi.hoisted(() => ({ mounted: undefined as boolean | undefined, effect: null as null | (() => void | (() => void)) }));
vi.mock('react', () => ({
  useState: (initial: boolean) => {
    react.mounted ??= initial;
    return [react.mounted, (next: boolean) => { react.mounted = next; }];
  },
  useEffect: (effect: () => void | (() => void)) => { react.effect = effect; },
}));
beforeEach(() => { vi.useFakeTimers(); react.mounted = undefined; });
afterEach(() => { vi.useRealTimers(); });

describe('useExitLinger (Settings unmount in AppModals)', () => {
  it('stays mounted until the exit has had time to finish', () => {
    expect(useExitLinger(true)).toBe(true);
    expect(useExitLinger(false)).toBe(true);
    react.effect!();
    vi.advanceTimersByTime(OVERLAY_EXIT_MS - 1);
    expect(useExitLinger(false)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(useExitLinger(false)).toBe(false);
  });

  it('cancels the unmount when reopened during the exit', () => {
    useExitLinger(true);
    useExitLinger(false);
    const cancel = react.effect!() as () => void;
    useExitLinger(true);
    cancel();
    vi.advanceTimersByTime(OVERLAY_EXIT_MS);
    expect(useExitLinger(true)).toBe(true);
  });

  it('does not mount something never opened', () => {
    expect(useExitLinger(false)).toBe(false);
  });
});

describe('overlay exit wiring', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

  it('AppModals keeps Settings mounted on the lingering flag', () => {
    const source = read('../components/AppModals.tsx');
    expect(source).toContain('useExitLinger(isLifeProfileModalOpen)');
    expect(source).toContain('{settingsMounted && (');
  });

  it('TasksTabPanel keeps the filter under AnimatePresence and anchored through exit', () => {
    const source = read('../components/dashboard/TasksTabPanel.tsx');
    expect(source).toMatch(/<AnimatePresence onExitComplete[^\n]*setFilterMounted\(false\)[^\n]*\s+\{filterOpen && \(\s+<TaskFilterPopover/);
    expect(source).toContain('useAnchoredPopover(filterMounted)');
  });
});
