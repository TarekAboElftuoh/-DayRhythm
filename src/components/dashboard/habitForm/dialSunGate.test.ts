import { describe, expect, it } from 'vitest';
import { resolvePrayerWindows } from '../../../engines/prayer/prayerWindows';
import { gateSunSessions } from '../../../engines/rhythm/anchorMatrix';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../../types/dayrhythm';
import { ISO, plan, prayers, profile, sunSessions } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import { computeDailySunlightSessions } from '../../../engines/sunlightEngine';
import { buildDialMagnets } from './habitDialMath';
import { buildMagnetPeriods, dialSunSessions, resolveDialEdges } from './useHabitMagnets';

const windows = resolvePrayerWindows(prayers, profile, 2);

/** The sun sessions each dial surface offers: arcs, chips, snap edges and drag magnets. */
function surfaces(all: ReturnType<typeof computeDailySunlightSessions>, linked?: string) {
  const sessions = dialSunSessions(all, linked);
  const periods = buildMagnetPeriods(plan, prayers, windows, sessions, 2);
  const ctx = { todayIso: ISO, weekday: 2, prayers, plan, profile, sunSessions: sessions };
  const ids = (keys: string[]) =>
    [...new Set(keys.filter((k) => k.startsWith('sun-')).map((k) => k.slice(4).replace(/-end$/, '')))].sort();
  return {
    arcs: sessions.map((s) => s.id).sort(),
    chips: ids(periods.map((p) => p.period)),
    edges: ids(resolveDialEdges(periods, sessions, ctx).map((e) => e.period)),
    magnets: ids(buildDialMagnets(prayers, plan, profile, sessions, 15).map((m) => m.key)),
  };
}
const all = (ids: string[]) => ({ arcs: ids, chips: ids, edges: ids, magnets: ids });
const IDS = sunSessions.map((s) => s.id);

describe('dial sun sessions follow the settings toggles', () => {
  it('shows only the switched-on sessions, in all eight combinations', () => {
    for (let mask = 0; mask < 8; mask++) {
      const set = sunSessions.map((s, i) => ({ ...s, enabled: Boolean(mask & (1 << i)) }));
      expect(surfaces(set)).toEqual(all(set.filter((s) => s.enabled).map((s) => s.id).sort()));
    }
  });

  it('hides everything when the master switch is off, from the engine as the app builds it', () => {
    const computed = computeDailySunlightSessions(prayers, null, { ...DEFAULT_SUNLIGHT_SETTINGS, enabled: false });
    const gated = gateSunSessions(computed, { enabled: false, deferredByTravel: false, quietDay: false });
    expect(gated).toHaveLength(3);
    expect(surfaces(gated)).toEqual(all([]));
  });

  it('keeps cloudy, travel and quiet days', () => {
    const days = [
      sunSessions.map((s) => ({ ...s, isCloudBlocked: true })),
      gateSunSessions(sunSessions, { enabled: true, deferredByTravel: true, quietDay: false }),
      gateSunSessions(sunSessions, { enabled: true, deferredByTravel: false, quietDay: true }),
    ];
    for (const day of days) expect(surfaces(day)).toEqual(all([...IDS].sort()));
  });

  it('keeps an off session the edited habit is linked to, from either end', () => {
    const off = sunSessions.map((s) => ({ ...s, enabled: false }));
    for (const linked of ['sun-noon', 'sun-noon-end']) expect(surfaces(off, linked)).toEqual(all(['noon']));
    expect(surfaces(off, 'dhuhr')).toEqual(all([]));
  });
});
