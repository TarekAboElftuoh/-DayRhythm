import { describe, expect, it } from 'vitest';
import { shouldApplyFirestoreSnapshot } from './applyRemote';

describe('shouldApplyFirestoreSnapshot (stale-entity rejection)', () => {
  it('cold start applies everything', () => {
    expect(shouldApplyFirestoreSnapshot(1, 999, false)).toBe(true);
    expect(shouldApplyFirestoreSnapshot(undefined, 0, false)).toBe(true);
  });
  it('after hydration rejects older, equal and timestamp-less snapshots', () => {
    expect(shouldApplyFirestoreSnapshot(99, 100, true)).toBe(false);
    expect(shouldApplyFirestoreSnapshot(100, 100, true)).toBe(false);
    expect(shouldApplyFirestoreSnapshot(undefined, 100, true)).toBe(false);
  });
  it('after hydration applies strictly newer snapshots (offline catch-up)', () => {
    expect(shouldApplyFirestoreSnapshot(101, 100, true)).toBe(true);
    expect(shouldApplyFirestoreSnapshot(5, 0, true)).toBe(true);
  });
});
