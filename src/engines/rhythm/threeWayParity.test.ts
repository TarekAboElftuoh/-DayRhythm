import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { GeoLocation, HabitMagnetPeriod, LifeProfile } from '../../types/dayrhythm';
import { HeroPrayerStrip } from '../../components/dashboard/HeroPrayerStrip';
import { conflictWalls } from '../../components/dashboard/habitForm/dialDuration';
import { buildMagnetPeriods, buildPrayerArcs } from '../../components/dashboard/habitForm/useHabitMagnets';
import { foldSpan, prayerSpans, shownGuardFrom } from '../prayer/prayerSpans';
import { formatMinutes12h, formatMinutes24h, getTimeZoneUtcOffsetHours } from '../prayerEngine';
import { computeDailySunlightSessions } from '../sunlightEngine';
import { habitHardIntervals, resolveAnchorEdge } from './anchorMatrix';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { buildDayContext } from './dayContext';
import { checkSmartScheduleConflict } from './smartConflicts';
import { buildLockedIntervalsAndBlocks } from './timelineIntervals';

const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation => ({
  id, nameAr: id, nameEn: id, lat, lng, timeZone,
  tzOffsetHours: getTimeZoneUtcOffsetHours(timeZone),
});

const CITIES: GeoLocation[] = [
  city('mansoura', 31.0409, 31.3785, 'Africa/Cairo'),
  city('london', 51.5074, -0.1278, 'Europe/London'),
  city('stockholm', 59.3293, 18.0686, 'Europe/Stockholm'),
  city('new_york', 40.7128, -74.006, 'America/New_York'),
  city('sydney', -33.8688, 151.2093, 'Australia/Sydney'),
  city('kiritimati', 1.8721, -157.4278, 'Pacific/Kiritimati'),
];

const CORE_DATES = [
  '2026-01-14', // normal Wednesday
  '2026-01-16', // Friday (Jumu'ah)
  '2026-02-25', // Ramadan 2026
  '2026-03-08', // US DST spring
  '2026-03-29', // EU/UK DST spring
  '2026-04-05', // Sydney DST fall
  '2026-10-25', // EU/UK DST fall
];

const CUSTOM_DURATIONS: NonNullable<LifeProfile['prayerDurations']> = {
  fajr: 50, dhuhr: 30, asr: 25, maghrib: 30, isha: 30, jumuah: 60,
};

const toMinuteSet = (ranges: ReadonlyArray<readonly [number, number]>): Set<number> => {
  const s = new Set<number>();
  for (const [from, to] of ranges) {
    for (let m = from; m < to; m += 1) s.add(m);
  }
  return s;
};

describe('3-way prayer time parity (Grid / Dial / Conflicts / Anchors)', () => {
  it('maintains 0-minute desync across 6 cities, DST, Friday, Ramadan, leads 0/10/15/30, and custom durations', () => {
    const cases: Array<{ loc: GeoLocation; iso: string; lead: number; customDur: boolean }> = [];
    for (const loc of CITIES) {
      for (const iso of CORE_DATES) {
        for (const lead of [0, 10, 15, 30]) {
          cases.push({ loc, iso, lead, customDur: false });
        }
      }
      cases.push({ loc, iso: '2026-01-16', lead: 15, customDur: true });
    }
    const london = CITIES[1];
    for (const lead of [0, 10, 15, 30]) {
      cases.push({ loc: london, iso: '2026-06-21', lead, customDur: false });
      cases.push({ loc: london, iso: '2026-05-16', lead, customDur: true });
    }

    for (const { loc, iso, lead, customDur } of cases) {
      const profile: LifeProfile = {
        ...DEFAULT_LIFE_PROFILE,
        adhanLeadMinutes: lead,
        ...(customDur ? { prayerDurations: CUSTOM_DURATIONS } : {}),
      };
      const ctx = buildDayContext({ iso, location: loc, timeZone: loc.timeZone!, profile });
      const spans = prayerSpans(ctx.prayers, profile, ctx.weekday);
      const { lockedBlocks } = buildLockedIntervalsAndBlocks(ctx.prayers, ctx.plan, profile, ctx.weekday);
      const hard = habitHardIntervals(ctx.prayers, ctx.plan, profile, ctx.weekday);
      const arcs = buildPrayerArcs(spans);
      const sessions = computeDailySunlightSessions(ctx.prayers, null);
      const periods = buildMagnetPeriods(ctx.plan, ctx.prayers, spans, sessions, ctx.weekday);
      const mCtx = { todayIso: iso, weekday: ctx.weekday, prayers: ctx.prayers, plan: ctx.plan, profile, sunSessions: sessions };

      const restBlocks = lockedBlocks.filter((b) => b.kind !== 'prayer' && b.kind !== 'system');
      const restSpans: Array<[number, number]> = restBlocks.map((b) => [b.startMin, b.endMin]);

      const heroHtml = renderToStaticMarkup(
        React.createElement(HeroPrayerStrip, {
          language: 'ar',
          prayers: ctx.prayers,
          showLivePrayer: true,
          nowMinutes: 0,
          nextObligatoryPrayerId: 'fajr',
        })
      );
      const heroBoldTimes = [...heroHtml.matchAll(/data-prayer-time=""[^>]*><span dir="rtl"[^>]*><bdi dir="ltr">([^<]+)<\/bdi> ([صم])/g)].map((m) => `${m[1]} ${m[2]}`);
      expect(heroBoldTimes).toHaveLength(spans.length);
      expect(heroHtml.includes('تنبيه')).toBe(lead > 0);

      // 1. Per-prayer headline & anchor parity
      for (let i = 0; i < spans.length; i += 1) {
        const span = spans[i];
        const adhanMod = ((span.adhan % 1440) + 1440) % 1440;
        const expectedAdhanAr = formatMinutes12h(adhanMod, 'ar');
        const primary = lockedBlocks.find((b) => b.id === `locked_prayer_${span.id}`);
        const arc = arcs.find((a) => a.period === span.id);
        const strip = periods.find((p) => p.period === span.id);

        expect(heroBoldTimes[i]).toBe(expectedAdhanAr);
        expect(primary?.adhanMin).toBe(adhanMod);
        expect(((arc!.adhan % 1440) + 1440) % 1440).toBe(adhanMod);
        expect(strip?.rangeAr.startsWith(expectedAdhanAr)).toBe(true);

        const beforeEdge = resolveAnchorEdge({ period: span.id as HabitMagnetPeriod, edge: 'before' }, mCtx);
        const afterEdge = resolveAnchorEdge({ period: span.id as HabitMagnetPeriod, edge: 'after' }, mCtx);
        expect(beforeEdge.min).toBe(span.guardFrom);
        expect(afterEdge.min).toBe(span.end);

        // smartConflicts flags at guardFrom and does NOT flag prayer at guardFrom - 1
        const atGuard = ((span.guardFrom % 1440) + 1440) % 1440;
        const beforeGuard = ((span.guardFrom - 1) % 1440 + 1440) % 1440;
        const hit = checkSmartScheduleConflict({
          time24: formatMinutes24h(atGuard), durationMinutes: 0, dateIso: iso,
          prayers: ctx.prayers, plan: ctx.plan, profile, occupiedBlocks: [],
        });
        expect(hit.warnings.some((w) => w.includes('صلاة'))).toBe(true);

        const miss = checkSmartScheduleConflict({
          time24: formatMinutes24h(beforeGuard), durationMinutes: 0, dateIso: iso,
          prayers: ctx.prayers, plan: ctx.plan, profile, occupiedBlocks: [],
        });
        const inAnotherPrayer = spans.some((other) =>
          foldSpan(other.guardFrom, other.end).some(([s, e]) => beforeGuard >= s && beforeGuard < e)
        );
        if (!inAnotherPrayer) {
          expect(miss.warnings.some((w) => w.includes('صلاة'))).toBe(false);
        }
      }

      // 2. Minute-set union equality across Grid (+ rest-trimmed guard), habitHardIntervals, and Dial conflictWalls
      const gridPrayerMins = toMinuteSet(
        lockedBlocks.filter((b) => b.kind === 'prayer').map((b) => [b.startMin, b.endMin] as const)
      );
      for (const span of spans) {
        const shown = shownGuardFrom(span, restSpans);
        for (const [s, e] of foldSpan(span.guardFrom, shown)) {
          for (let m = s; m < e; m += 1) gridPrayerMins.add(m);
        }
      }
      const hardPrayerMins = toMinuteSet(hard.filter((h) => h.kind === 'prayer').map((h) => [h.startMin, h.endMin] as const));
      const dialPrayerMins = toMinuteSet(conflictWalls([], arcs).map((w) => [w.from, w.to] as const));

      expect(gridPrayerMins).toEqual(hardPrayerMins);
      expect(dialPrayerMins).toEqual(hardPrayerMins);

      // 3. Grid prayer blocks never overlap rest blocks except D3(a) post-midnight Isha inside morning sleep tail
      const prayerBlocks = lockedBlocks.filter((b) => b.kind === 'prayer');
      for (const pb of prayerBlocks) {
        const span = spans.find((s) => pb.id === `locked_prayer_${s.id}` || pb.id === `locked_prayer_${s.id}_wrap`)!;
        const isD3PostMidnightIsha = span.id === 'isha' && span.adhan >= 1440;
        for (const rb of restBlocks) {
          const overlaps = pb.startMin < rb.endMin && pb.endMin > rb.startMin;
          if (overlaps) {
            expect(isD3PostMidnightIsha && rb.kind === 'sleep').toBe(true);
          }
        }
      }
    }
  }, 30_000);
});
