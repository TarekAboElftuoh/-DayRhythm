import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { GeoLocation } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../../engines/rhythm/constants';
import { buildDayContext } from '../../../engines/rhythm/dayContext';
import { getTimeZoneUtcOffsetHours } from '../../../engines/prayerEngine';
import { findLockedCollision } from '../../../engines/rhythm/timelineIntervals';
import { conflictWalls, habitSpan, wallOverlaps } from './dialDuration';
import { dialWalls, wallBands } from './dialWalls';
import { HabitDialArtwork } from './HabitDialArtwork';
import { HabitDialPrayerLayer } from './HabitDialPrayerLayer';
import { buildDialSectorRuns, buildDialSectors } from './habitDialMath';
import { dialAnchorAt, minToDeg, pt } from './radialDialMath';
import type { PrayerArc } from './useHabitMagnets';

const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation => ({
  id, nameAr: id, nameEn: id, lat, lng, timeZone, tzOffsetHours: getTimeZoneUtcOffsetHours(timeZone),
});
const CITIES = [
  city('mansoura', 31.0409, 31.3785, 'Africa/Cairo'), city('london', 51.5074, -0.1278, 'Europe/London'),
  city('sydney', -33.8688, 151.2093, 'Australia/Sydney'), city('riyadh', 24.7136, 46.6753, 'Asia/Riyadh'),
];
const DATES = ['2026-01-15', '2026-03-20', '2026-06-21', '2026-09-10', '2026-12-17'];
const days = () => CITIES.flatMap((location) => DATES.map((iso) =>
  buildDayContext({ iso, location, timeZone: location.timeZone!, profile: DEFAULT_LIFE_PROFILE })));

describe('dial exact parity', () => {
  it('every sector boundary is the exact minute its period starts, and prayer sectors start on the adhan', () => {
    const adhanKey = { dhuhr: 'after-dhuhr', asr: 'after-asr' } as const;
    for (const ctx of days()) {
      const runs = buildDialSectorRuns(ctx.prayers, ctx.plan);
      const sectors = buildDialSectors(runs, ctx.prayers, ctx.plan, DEFAULT_LIFE_PROFILE, 15);
      for (const s of sectors) {
        if (sectors.length < 2) continue;
        const wrap = (m: number) => ((m % 1440) + 1440) % 1440;
        expect(dialAnchorAt(wrap(s.from), ctx.prayers, ctx.plan)).toBe(s.key);
        expect(dialAnchorAt(wrap(s.from - 1), ctx.prayers, ctx.plan)).not.toBe(s.key);
        expect(dialAnchorAt(wrap(s.to - 1), ctx.prayers, ctx.plan)).toBe(s.key);
        expect(dialAnchorAt(wrap(s.to), ctx.prayers, ctx.plan)).not.toBe(s.key);
        expect(Math.abs(s.from - s.start)).toBeLessThan(5);
        expect(Math.abs(s.to - s.end)).toBeLessThan(5);
      }
      for (const [id, key] of Object.entries(adhanKey)) {
        const adhan = ctx.prayers.find((p) => p.id === id)!.adhanMinutes;
        const sector = sectors.find((s) => s.key === key)!;
        expect(sector.from).toBe(Math.ceil(adhan));
        expect(minToDeg(sector.from)).toBe(minToDeg(Math.ceil(adhan)));
      }
    }
  });

  it('the rendered prayer line runs edge to edge (guard start to prayer end), full strength from the Adhan, with no tick', () => {
    const arcs: PrayerArc[] = [{ period: 'dhuhr', adhan: 720, from: 705, to: 760 }];
    const html = renderToStaticMarkup(h(HabitDialPrayerLayer, { arcs, period: 'dhuhr' }));
    const start = pt(89, minToDeg(705));
    const adhan = pt(89, minToDeg(720));
    const end = pt(89, minToDeg(760));
    expect(html).toContain(`d="M${start.x} ${start.y}A89 89 0 0 1 ${end.x} ${end.y}"`);
    expect(html).toContain(`d="M${adhan.x} ${adhan.y}A89 89 0 0 1 ${end.x} ${end.y}"`);
    expect(html).not.toContain('<line');
    expect(html).not.toContain('stroke-linecap');
    expect(html).not.toContain('<circle');
    expect(html).not.toContain('stroke-dasharray');
  });

  it('duration overlap with the walls equals the placer collision for every 5-min start', () => {
    for (const ctx of days()) {
      const walls = dialWalls({ todayIso: ctx.iso, weekday: ctx.plan.weekday, prayers: ctx.prayers, plan: ctx.plan, profile: DEFAULT_LIFE_PROFILE },
        { sleepLink: false }, []);
      const bands = wallBands(walls);
      const prayer = walls.filter((w) => w.kind === 'prayer').map((w) => ({ from: w.startMin, to: w.endMin }));
      const flat = [...conflictWalls(bands, []), ...prayer];
      const hard = walls.filter((w) => w.kind !== 'suhoor');
      for (const dur of [15, 45, 90]) {
        for (let start = 0; start + dur <= 1440; start += 5) {
          const hit = wallOverlaps(habitSpan(start, dur), flat).length > 0;
          expect(hit).toBe(findLockedCollision(start, start + dur, hard) !== null);
          const before = wallOverlaps(habitSpan((start + dur) % 1440, dur, 'before'), flat);
          expect(before.length > 0).toBe(hit);
        }
      }
    }
  });

  it('draws no orphan dots: only the track and the handle are circles, with no halo', () => {
    const html = renderToStaticMarkup(h(HabitDialArtwork, {
      activeKey: 'after-dhuhr', anyFree: false, bound: null, conflicting: true,
      habitDurationMin: 30, habitMagnet: { period: 'dhuhr', edge: 'after' }, reminderOnly: false,
      handle: { min: 720, side: 'after' }, snapPulse: 0, sectors: [],
      magnetState: {
        arcs: [{ period: 'dhuhr', adhan: 720, from: 705, to: 760 }], bands: [],
        sessions: [{ id: 'morning', startMinutes: 400, endMinutes: 500 }],
      },
    } as never));
    const circles = html.match(/<circle[^>]*>/g) ?? [];
    expect(circles).toHaveLength(2); // track ring, handle
    expect(circles.filter((c) => c.includes('r="2.5"') || c.includes('r="2"'))).toHaveLength(0);
  });
});
