import { describe, expect, it } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import type { LifeProfile } from '../../types/dayrhythm';
import { applyCeilingHours, applySleepHours, changedKeys, isDraftDirty, mergeIncomingProfile, sleepHoursOf } from './draftState';

const saved: LifeProfile = { ...DEFAULT_LIFE_PROFILE, weightKg: 80, cupSizeMl: 250, sleepTargetMinutes: 450 };

describe('settings draft', () => {
  it('merge keeps touched fields and refreshes the rest', () => {
    const draft = { ...saved, weightKg: 85 };
    const incoming = { ...saved, weightKg: 90, cupSizeMl: 330 };
    const merged = mergeIncomingProfile(draft, incoming, new Set<keyof LifeProfile>(['weightKg']));
    expect(merged.weightKg).toBe(85);
    expect(merged.cupSizeMl).toBe(330);
  });

  it('discard restores the saved profile', () => {
    const draft = { ...saved, weightKg: 85 };
    const touched = new Set(changedKeys(saved, draft));
    expect(isDraftDirty(draft, saved, touched)).toBe(true);
    const restored = mergeIncomingProfile(draft, saved, new Set());
    expect(restored).toEqual(saved);
    expect(isDraftDirty(restored, saved, new Set())).toBe(false);
  });

  it('is clean again when an edit is reverted by hand', () => {
    expect(isDraftDirty({ ...saved }, saved, new Set<keyof LifeProfile>(['weightKg']))).toBe(false);
  });

  it('the one sleep control saves one value, 4 to 12 hours', () => {
    const next = applySleepHours(saved, 8);
    expect(changedKeys(saved, next)).toEqual(['sleepTargetMinutes']);
    expect(next.sleepTargetMinutes).toBe(480);
    expect(applySleepHours(saved, 2).sleepTargetMinutes).toBe(240);
    expect(applySleepHours(saved, 14).sleepTargetMinutes).toBe(720);
    expect(sleepHoursOf(next)).toBe(8);
  });

  it('the ceiling input writes one value, 2 to 16 hours, default 8', () => {
    const next = applyCeilingHours(saved, 10);
    expect(changedKeys(saved, next)).toEqual(['dailyCapacityHours']);
    expect([1, 40, NaN].map((h) => applyCeilingHours(saved, h).dailyCapacityHours)).toEqual([2, 16, 8]);
  });
});
