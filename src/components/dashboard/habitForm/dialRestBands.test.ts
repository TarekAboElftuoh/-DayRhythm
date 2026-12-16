import { describe, expect, it } from 'vitest';
import type { GeoLocation } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../../engines/rhythm/constants';
import { addDaysToIso, buildDayContext } from '../../../engines/rhythm/dayContext';
import { absoluteBedtime, morningSleepStart } from '../../../engines/rhythm/sleepHabitWindow';
import { buildLockedIntervalsAndBlocks } from '../../../engines/rhythm/timelineIntervals';
import { dialRestBands } from './dialRestBands';
import { arcPath, ringArc } from './radialDialMath';

const city = (id: string, lat: number, lng: number, tzOffsetHours: number, timeZone: string): GeoLocation =>
  ({ id, nameAr: id, nameEn: id, lat, lng, tzOffsetHours, timeZone });
const CITIES = [
  city('mansoura', 31.0409, 31.3785, 2, 'Africa/Cairo'), city('london', 51.5074, -0.1278, 0, 'Europe/London'),
  city('newyork', 40.7128, -74.006, -5, 'America/New_York'), city('stockholm', 59.3293, 18.0686, 1, 'Europe/Stockholm'),
  city('sydney', -33.8688, 151.2093, 10, 'Australia/Sydney'),
];
const profile = { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [1, 4] };

const key = (xs: Array<[number, number]>) => xs.map((x) => x.join('-')).sort().join();

describe('dial rest bands', () => {
  it('equal the timeline walls every day of 2026, never a full ring, never NaN', () => {
    const out: string[] = [];
    let skippedNights = 0;
    let lateBeds = 0;
    let joined = 0;
    for (const location of CITIES) {
      for (let iso = '2026-01-01'; iso <= '2026-12-31'; iso = addDaysToIso(iso, 1)) {
        const { prayers, plan } = buildDayContext({ iso, location, timeZone: location.timeZone!, profile });
        const bands = dialRestBands(prayers, plan, profile, plan.weekday);
        const walls = buildLockedIntervalsAndBlocks(prayers, plan, profile, plan.weekday).collisionIntervals
          .filter((i) => i.kind !== 'prayer' && i.endMin > i.startMin);
        const unjoined = bands.flatMap((b): Array<[number, number]> =>
          b.to > 1440 ? [[b.from, 1440], [0, b.to - 1440]] : [[b.from, b.to]]);
        const tag = `${location.id} ${iso}`;
        if (key(unjoined) !== key(walls.map((w) => [w.startMin, w.endMin]))) out.push(`${tag} parity`);
        for (const b of bands) {
          if (b.to - b.from <= 0 || b.to - b.from >= 1440) out.push(`${tag} span ${b.from}-${b.to}`);
          if (b.to > 1440) joined += 1;
          if (b.to > 1440 && morningSleepStart(plan) !== 0) out.push(`${tag} joined over awake time`);
          if (/NaN/.test(arcPath(b.from / 4, b.to / 4) + ringArc(100, b.from, b.to))) out.push(`${tag} NaN`);
        }
        const dawn = plan.dayStartMin ?? plan.wakeMin;
        if (morningSleepStart(plan) >= dawn) {
          skippedNights += 1;
          if (bands.some((b) => b.kind === 'sleep' && (b.to > 1440 || b.from < dawn))) out.push(`${tag} invented tail`);
        }
        if (absoluteBedtime(plan) >= 1440) {
          lateBeds += 1;
          if (bands.some((b) => b.kind === 'sleep' && b.to >= 1440)) out.push(`${tag} invented night`);
        }
      }
    }
    expect(out).toEqual([]);
    expect([joined > 0, skippedNights > 0, lateBeds > 0]).toEqual([true, true, true]);
  });
});
