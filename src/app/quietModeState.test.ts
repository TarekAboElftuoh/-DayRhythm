import { describe, expect, it } from 'vitest';
import {
  loadQuietState, pickIncomingQuiet, quietSig, QUIET_MODE_KEY, QUIET_UNTIL_KEY, QUIET_UPDATED_AT_KEY,
} from './quietModeState';
import { resolveFastingOverride } from './useCoreProfileState';

const NOW = 1_000_000;
const store = (mode: string, until: string) => {
  const mem = new Map([[QUIET_MODE_KEY, mode], [QUIET_UNTIL_KEY, until], [QUIET_UPDATED_AT_KEY, '5']]);
  return { mem, getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
};

describe('loadQuietState', () => {
  it('expires a meeting whose end passed, without bumping updatedAt', () => {
    const s = store('silent_all', String(NOW - 1));
    expect(loadQuietState(NOW, s)).toEqual({ mode: 'normal', untilTs: null, remainingSec: 0 });
    expect(s.mem.get(QUIET_MODE_KEY)).toBe('normal');
    expect(s.mem.get(QUIET_UPDATED_AT_KEY)).toBe('5');
  });
  it('keeps a running meeting and an open-ended one', () => {
    expect(loadQuietState(NOW, store('mute_audio', String(NOW + 90_000)))).toEqual({ mode: 'mute_audio', untilTs: NOW + 90_000, remainingSec: 90 });
    expect(loadQuietState(NOW, store('vibrate_only', 'null'))).toEqual({ mode: 'vibrate_only', untilTs: null, remainingSec: 0 });
  });
});

describe('pickIncomingQuiet', () => {
  const current = { mode: 'silent_all' as const, untilTs: NOW + 60_000, updatedAt: 10 };
  it('applies a newer end time for the same mode', () => {
    expect(pickIncomingQuiet({ mode: 'silent_all', untilTs: NOW + 120_000, updatedAt: 11 }, current, NOW)?.untilTs).toBe(NOW + 120_000);
  });
  it('ignores older, identical and end-time-less updates', () => {
    expect(pickIncomingQuiet({ mode: 'silent_all', untilTs: NOW + 120_000, updatedAt: 9 }, current, NOW)).toBeNull();
    expect(pickIncomingQuiet({ mode: 'silent_all', untilTs: current.untilTs, updatedAt: 11 }, current, NOW)).toBeNull();
    expect(pickIncomingQuiet({ mode: 'silent_all', updatedAt: 11 }, current, NOW)).toBeNull();
  });
  it('treats an already-ended remote meeting as normal', () => {
    expect(pickIncomingQuiet({ mode: 'mute_audio', untilTs: NOW - 1, updatedAt: 11 }, current, NOW)?.mode).toBe('normal');
  });
  it('signature changes with the end time', () => {
    expect(quietSig('silent_all', 1, true)).not.toBe(quietSig('silent_all', 2, true));
  });
});

describe('resolveFastingOverride', () => {
  it('applies only on its own day', () => {
    expect(resolveFastingOverride('fasting', '2026-01-01', '2026-01-01')).toBe('fasting');
    expect(resolveFastingOverride('fasting', '2026-01-01', '2026-01-02')).toBe('auto');
    expect(resolveFastingOverride('normal', '', '2026-01-02')).toBe('auto');
  });
});
