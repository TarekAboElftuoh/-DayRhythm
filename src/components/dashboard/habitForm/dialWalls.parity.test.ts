import { describe, expect, it } from 'vitest';
import type { GeoLocation } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../../engines/rhythm/constants';
import { addDaysToIso, buildDayContext } from '../../../engines/rhythm/dayContext';
import { previewFixedSlot, previewMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { resolvePrayerWindows } from '../../../engines/prayer/prayerWindows';
import { getTimeZoneUtcOffsetHours } from '../../../engines/prayerEngine';
import { computeDailySunlightSessions } from '../../../engines/sunlightEngine';
import { checkHabitChoiceConflict } from './habitChoiceConflict';
import { dialWalls, wallBands } from './dialWalls';
import { to24 } from './radialDialMath';
import { buildMagnetPeriods, resolveDialEdges } from './useHabitMagnets';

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

const DATES_2026 = Array.from({ length: 14 }, (_, i) => addDaysToIso('2026-01-01', i * 28)).filter((d) => d.startsWith('2026-'));

describe('dialWalls & habitChoiceConflict parity with resolvePinnedSlots', () => {
  it('8 cities x every 28th day x 96 starts x dur 5/15 matches placer with zero ghosts', () => {
    for (const location of CITIES) {
      for (const iso of DATES_2026) {
        const ctx = buildDayContext({ iso, location, timeZone: location.timeZone!, profile: DEFAULT_LIFE_PROFILE });
        const mCtx = { todayIso: ctx.iso, weekday: ctx.weekday, prayers: ctx.prayers, plan: ctx.plan, profile: DEFAULT_LIFE_PROFILE };

        // 1. Fixed-time parity: form conflict iff placer blocked (excluding Suhoor per D3).
        for (const dur of [5, 15]) {
          for (let start = 0; start < 1440; start += 15) {
            const t24 = to24(start);
            const slot = previewFixedSlot(null, t24, 'any-free-slot', dur, [], mCtx);
            const verdict = checkHabitChoiceConflict({
              magnet: null, magnetSlot: undefined, anchor: 'any-free-slot', fixedTime24: t24,
              durationMin: dur, todayIso: ctx.iso, prayers: ctx.prayers, plan: ctx.plan,
              profile: DEFAULT_LIFE_PROFILE, occupiedBlocks: [], habits: [],
            });
            const expected = Boolean(slot?.blocked && slot.blocked.kind !== 'suhoor');
            expect(verdict.hasConflict).toBe(expected);
          }
        }

        // 2. Linked edge parity: conflict iff slot.blocked.
        const windows = resolvePrayerWindows(ctx.prayers, DEFAULT_LIFE_PROFILE, ctx.weekday);
        const sessions = computeDailySunlightSessions(ctx.prayers, null);
        const periods = buildMagnetPeriods(ctx.plan, ctx.prayers, windows, sessions, ctx.weekday);
        const edges = resolveDialEdges(periods, sessions, mCtx);
        for (const edge of edges) {
          const magnet = { period: edge.period, edge: edge.edge };
          const slot = previewMagnetSlot(null, magnet, 15, [], mCtx);
          const verdict = checkHabitChoiceConflict({
            magnet, magnetSlot: slot, anchor: 'any-free-slot', fixedTime24: '',
            durationMin: 15, todayIso: ctx.iso, prayers: ctx.prayers, plan: ctx.plan,
            profile: DEFAULT_LIFE_PROFILE, occupiedBlocks: [], habits: [],
          });
          expect(verdict.hasConflict).toBe(Boolean(slot?.blocked));
        }

        // 3. wallBands minute set == non-prayer wall minute set; no NaN, no band >= 1440.
        const walls = dialWalls(mCtx, { sleepLink: false }, []);
        const bands = wallBands(walls);
        const wallMins = new Set<number>();
        for (const w of walls) {
          if (w.kind === 'prayer' || w.endMin <= w.startMin) continue;
          const from = Math.max(0, w.startMin);
          const to = Math.min(1440, w.endMin);
          for (let m = from; m < to; m++) wallMins.add(m);
        }
        const bandMins = new Set<number>();
        for (const b of bands) {
          expect(Number.isNaN(b.from)).toBe(false);
          expect(Number.isNaN(b.to)).toBe(false);
          expect(b.to).toBeGreaterThan(b.from);
          expect(b.to - b.from).toBeLessThan(1440);
          for (let m = b.from; m < b.to; m++) bandMins.add(m);
        }
        expect(bandMins).toEqual(wallMins);
      }
    }
  }, 60_000);
});
