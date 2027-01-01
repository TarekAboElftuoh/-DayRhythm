import { describe, expect, it } from 'vitest';
import type { GeoLocation } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../../engines/rhythm/constants';
import { buildDayContext } from '../../../engines/rhythm/dayContext';
import { getHabitAnchorWindow } from '../../../engines/rhythm/habitAnchors';
import { getTimeZoneUtcOffsetHours } from '../../../engines/prayerEngine';
import { buildDialSectorRuns, buildDialSectors, wrapDayMin } from './habitDialMath';
import { dialAnchorAt, SNAP } from './radialDialMath';

const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation => ({
  id, nameAr: id, nameEn: id, lat, lng, timeZone,
  tzOffsetHours: getTimeZoneUtcOffsetHours(timeZone),
});

const CITIES: GeoLocation[] = [
  city('mansoura', 31.0409, 31.3785, 'Africa/Cairo'),
  city('london', 51.5074, -0.1278, 'Europe/London'),
  city('stockholm', 59.3293, 18.0686, 'Europe/Stockholm'),
  city('new_york', 40.7128, -74.006, 'America/New_York'),
  city('riyadh', 24.7136, 46.6753, 'Asia/Riyadh'),
  city('tokyo', 35.6762, 139.6503, 'Asia/Tokyo'),
  city('sydney', -33.8688, 151.2093, 'Australia/Sydney'),
  city('jakarta', -6.2088, 106.8456, 'Asia/Jakarta'),
];

const SAMPLE_DATES = Array.from({ length: 12 }, (_, idx) => {
  const mm = String(idx + 1).padStart(2, '0');
  return [`2026-${mm}-01`, `2026-${mm}-15`];
}).flat();

describe('dial sector runs: disjoint, wrap-joined, single primary, wrapped Isha & before-sleep parity', () => {
  it('8 cities x 1st+15th of every month 2026 satisfy every run and icon invariant', () => {
    for (const location of CITIES) {
      for (const iso of SAMPLE_DATES) {
        const ctx = buildDayContext({ iso, location, timeZone: location.timeZone!, profile: DEFAULT_LIFE_PROFILE });
        const runs = buildDialSectorRuns(ctx.prayers, ctx.plan);
        const sectors = buildDialSectors(runs, ctx.prayers, ctx.plan, DEFAULT_LIFE_PROFILE, 15);

        const covered = new Set<number>();
        let total = 0;
        const distinctKeys = new Set(runs.map((r) => r.key));
        for (const r of runs) {
          const span = r.end - r.start;
          expect(span).toBeGreaterThan(0);
          if (distinctKeys.size > 1) expect(span).toBeLessThan(1440);
          total += span;
          for (let m = r.start; m < r.end; m += SNAP) {
            const mod = wrapDayMin(m);
            expect(covered.has(mod)).toBe(false);
            covered.add(mod);
          }
        }
        expect(total).toBe(1440);
        expect(covered.size).toBe(1440 / SNAP);

        const primaryCounts = new Map<string, number>();
        for (const s of sectors) {
          if (s.primary) primaryCounts.set(s.key, (primaryCounts.get(s.key) ?? 0) + 1);
          expect(Number.isNaN(s.rep)).toBe(false);
          expect(s.rep).toBeGreaterThanOrEqual(0);
          expect(s.rep).toBeLessThan(1440);
          expect(dialAnchorAt(s.rep, ctx.prayers, ctx.plan)).toBe(s.key);
          const midMin = wrapDayMin(Math.floor(((s.start + s.end) / 2) / SNAP) * SNAP);
          expect(dialAnchorAt(midMin, ctx.prayers, ctx.plan)).toBe(s.key);
        }
        for (const k of distinctKeys) expect(primaryCounts.get(k)).toBe(1);
      }
    }
  });

  it('London 2026-05-23 (wrapped Isha 00:04): 21:30 is after-maghrib and anchor window is non-inverted', () => {
    const london = CITIES[1];
    const ctx = buildDayContext({ iso: '2026-05-23', location: london, timeZone: london.timeZone!, profile: DEFAULT_LIFE_PROFILE });
    expect(dialAnchorAt(21 * 60 + 30, ctx.prayers, ctx.plan)).toBe('after-maghrib');
    const win = getHabitAnchorWindow('after-maghrib', ctx.prayers, ctx.plan, DEFAULT_LIFE_PROFILE);
    expect(win).not.toBeNull();
    expect(win!.end).toBeGreaterThan(win!.start);
  });

  it('A Coruña 2026-07-27 (bed past midnight): before-sleep run ends at 1440 and contains engine window end', () => {
    // Far west of its zone, so the night starts after midnight.
    const coruna = { ...CITIES[1], lat: 43.37, lng: -8.4, timeZone: 'Europe/Madrid' };
    const ctx = buildDayContext({ iso: '2026-07-27', location: coruna, timeZone: coruna.timeZone!, profile: DEFAULT_LIFE_PROFILE });
    const runs = buildDialSectorRuns(ctx.prayers, ctx.plan);
    const beforeSleep = runs.find((r) => r.key === 'before-sleep');
    const win = getHabitAnchorWindow('before-sleep', ctx.prayers, ctx.plan, DEFAULT_LIFE_PROFILE);
    expect(beforeSleep).toBeDefined();
    expect(beforeSleep!.end).toBe(1440);
    expect(win).not.toBeNull();
    expect(win!.end).toBeGreaterThanOrEqual(beforeSleep!.start);
    expect(win!.end).toBeLessThanOrEqual(beforeSleep!.end);
  });
});
