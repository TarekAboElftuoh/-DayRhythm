import { describe, expect, it } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { sanitizeLifeProfile } from '../../app/sanitizers';
import { mergeSunlightSettings } from '../../app/applySettingsExtras';
import { validateAndNormalizeSettingsPatch } from '../settingsPatchValidator';

const context = { sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS, timeline: { timelineView: 'grid' as const, showSystemEvents: true } };
const run = (patch: unknown) => validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE, patch, context);

describe('rhythm extra settings', () => {
  it.each([
    { sunlightSettings: { sessions: { noon: { customMinutes: 20 } } } },
    { timelineView: 'list' },
    { habitPause: { kind: 'rest', startDate: '2026-12-22', endDate: '2026-12-24' } },
    { soundRepeats: { pomodoro: 3 } },
  ])('survives the second validation pass: %o', (patch) => {
    const first = run(patch);
    expect(first.hasChanges).toBe(true);
    expect(first.diffs.length).toBeGreaterThan(0);
    const second = run(first.normalizedPatch);
    expect(second.hasChanges).toBe(true);
    expect(second.normalizedPatch).toEqual(first.normalizedPatch);
  });

  it('keeps profile keys through the sanitizer and marks alarm changes', () => {
    const result = run({
      enableWakeAlarm: false, workDayNapPolicy: 'skip', sunnahNapMin: 20, ringPauseSeconds: 3.5, vibrateSoundFamilies: [],
      habitPause: { kind: 'travel', startDate: '2026-12-22', endDate: '2026-12-23' },
    });
    expect(result.errors).toEqual([]);
    expect(result.affectsAlarms).toBe(true);
    expect(sanitizeLifeProfile({ ...DEFAULT_LIFE_PROFILE, ...result.profilePatch })).toMatchObject(result.profilePatch);
  });

  it('deep merges one sunlight session', () => {
    const merged = mergeSunlightSettings(DEFAULT_SUNLIGHT_SETTINGS, { sessions: { noon: { customMinutes: 20 } } });
    expect(merged.sessions.noon).toEqual({ ...DEFAULT_SUNLIGHT_SETTINGS.sessions.noon, customMinutes: 20 });
    expect(merged.sessions.morning).toEqual(DEFAULT_SUNLIGHT_SETTINGS.sessions.morning);
  });

  it('rejects bad values without a change', () => {
    const result = run({ sunnahNapMin: 15, sunlightSettings: { leadMinutes: 99 }, vibrateSoundFamilies: ['x'] });
    expect(result.errors).toHaveLength(3);
    expect(result.hasChanges).toBe(false);
  });
});

it('blocks prayer settings recursively while preserving other alarm preferences', () => {
  const result = run({
    oneTimeSilenceMinutes: 35, nested: { one_time_silence_minutes: 30 },
    soundRepeats: { prayer: 5, pomodoro: 2 }, vibrateSoundFamilies: [],
  });
  expect(result.blockedKeys).toEqual(['oneTimeSilenceMinutes', 'nested.one_time_silence_minutes', 'soundRepeats.prayer']);
  expect(result.warnings[0]).toContain('مواقيت الأذان ومدد الصلاة محمية');
  expect(result.normalizedPatch).not.toHaveProperty('oneTimeSilenceMinutes');
  expect(result.profilePatch).not.toHaveProperty('oneTimeSilenceMinutes');
  expect(result.appSettingsPatch.soundRepeats).toEqual({ pomodoro: 2 });
  expect(result.profilePatch.vibrateSoundFamilies).toContain('fajr');
});
