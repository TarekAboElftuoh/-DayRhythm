import { describe, expect, it } from 'vitest';
import {
  createShakeUndoGate,
  isShakeUndoGesture,
  SHAKE_UNDO_COOLDOWN_MS,
} from './shakeUndoDebounce';

describe('shakeUndoDebounce (3A3)', () => {
  it('detects shakes above the 2.6g threshold and ignores gentle motion', () => {
    expect(isShakeUndoGesture(null)).toBe(false);
    expect(isShakeUndoGesture({ x: 0, y: 9.81, z: 0 })).toBe(false);
    expect(isShakeUndoGesture({ x: 20, y: 18, z: 10 })).toBe(true);
  });

  it('debounces rapid double-shakes within cooldown and re-arms afterwards', () => {
    const gate = createShakeUndoGate(SHAKE_UNDO_COOLDOWN_MS);
    const t0 = 10_000;
    expect(gate.tryAcquire(t0)).toBe(true);
    expect(gate.tryAcquire(t0 + 16)).toBe(false);
    expect(gate.tryAcquire(t0 + 400)).toBe(false);
    expect(gate.tryAcquire(t0 + SHAKE_UNDO_COOLDOWN_MS - 1)).toBe(false);
    expect(gate.tryAcquire(t0 + SHAKE_UNDO_COOLDOWN_MS)).toBe(true);
  });
});
