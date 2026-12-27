import { describe, expect, it, vi } from 'vitest';
import { executeShieldActions } from './shield';

const base = { enabled: false, pcGrayscale: true, snoozeUntilEpochMs: 0 };

describe('shield actions', () => {
  it('writes once and keeps pcGrayscale', () => {
    let prefs = base;
    const write = vi.fn((next: typeof base) => { prefs = next; });
    executeShieldActions([{ operation: 'enable' }, { operation: 'snooze', minutes: 30 }], { read: () => prefs, write, nowMs: () => 1000 });
    expect(write).toHaveBeenCalledOnce();
    expect(prefs).toEqual({ enabled: true, pcGrayscale: true, snoozeUntilEpochMs: 1_801_000 });
  });
  it('rejects bad input and a failed write', () => {
    const write = vi.fn();
    const deps = { read: () => base, write, nowMs: () => 0 };
    expect(() => executeShieldActions([{ operation: 'snooze', minutes: 2000 }], deps)).toThrow();
    expect(write).not.toHaveBeenCalled();
    expect(() => executeShieldActions([{ operation: 'enable' }], deps)).toThrow();
  });
});
