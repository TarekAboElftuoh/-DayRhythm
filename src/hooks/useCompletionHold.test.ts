import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMPLETION_HOLD_MS, createCompletionHoldController } from './useCompletionHold';

afterEach(() => {
  vi.useRealTimers();
});

describe('useCompletionHold controller', () => {
  it('holds an id for 320ms then releases it and fires tick haptic', () => {
    vi.useFakeTimers();
    const snapshots: string[][] = [];
    const onAutoRelease = vi.fn();
    const ctrl = createCompletionHoldController((s) => snapshots.push([...s]), COMPLETION_HOLD_MS, onAutoRelease);

    ctrl.hold('t1');
    expect(ctrl.held.has('t1')).toBe(true);
    expect(onAutoRelease).not.toHaveBeenCalled();

    vi.advanceTimersByTime(COMPLETION_HOLD_MS - 1);
    expect(ctrl.held.has('t1')).toBe(true);
    expect(onAutoRelease).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(ctrl.held.has('t1')).toBe(false);
    expect(onAutoRelease).toHaveBeenCalledTimes(1);
    expect(snapshots).toEqual([['t1'], []]);
  });

  it('release cancels immediately without firing tick haptic', () => {
    vi.useFakeTimers();
    const onAutoRelease = vi.fn();
    const ctrl = createCompletionHoldController(() => {}, COMPLETION_HOLD_MS, onAutoRelease);

    ctrl.hold('t2');
    expect(ctrl.held.has('t2')).toBe(true);

    vi.advanceTimersByTime(100);
    ctrl.release('t2');
    expect(ctrl.held.has('t2')).toBe(false);

    vi.advanceTimersByTime(500);
    expect(onAutoRelease).not.toHaveBeenCalled();
  });

  it('touch defers pending rows until 1200ms after the latest interaction', () => {
    vi.useFakeTimers();
    const tick = vi.fn();
    const ctrl = createCompletionHoldController(() => {}, COMPLETION_HOLD_MS, tick);
    ctrl.touch();
    expect(vi.getTimerCount()).toBe(0);
    ctrl.hold('a');
    ctrl.hold('b');
    vi.advanceTimersByTime(300);
    ctrl.touch();
    vi.advanceTimersByTime(1100);
    ctrl.touch();
    expect([...ctrl.held]).toEqual(['a', 'b']);
    ctrl.release('a');
    vi.advanceTimersByTime(1199);
    expect([...ctrl.held]).toEqual(['b']);
    expect(tick).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(ctrl.held.size).toBe(0);
    expect(tick).toHaveBeenCalledOnce();
  });

  it('dispose clears all pending timers on unmount', () => {
    vi.useFakeTimers();
    const onAutoRelease = vi.fn();
    const onChange = vi.fn();
    const ctrl = createCompletionHoldController(onChange, COMPLETION_HOLD_MS, onAutoRelease);

    ctrl.hold('a');
    ctrl.hold('b');
    ctrl.touch();
    onChange.mockClear();

    ctrl.dispose();
    vi.advanceTimersByTime(1500);
    expect(onAutoRelease).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
