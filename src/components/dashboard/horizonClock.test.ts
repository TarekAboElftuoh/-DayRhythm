import { describe, expect, it } from 'vitest';
import { calculateEgyptianPrayerTimes } from '../../engines/prayerEngine';
import { buildHorizon, CLOCK_H, CLOCK_W, HORIZON_Y, moonPath, nearestMark, type HorizonInput } from './horizonClock';

const prayer = (id: HorizonInput['prayers'][number]['id'], adhanMinutes: number) => ({ id, adhanMinutes });
const WINTER: Omit<HorizonInput, 'nowMin'> = {
  sunriseMin: 412, maghribMin: 1021,
  prayers: [prayer('fajr', 318), prayer('sunrise', 412), prayer('dhuhr', 717), prayer('asr', 882), prayer('maghrib', 1021), prayer('isha', 1105)],
};
/** High latitude June: Isha falls after midnight. */
const NORTH: Omit<HorizonInput, 'nowMin'> = {
  sunriseMin: 283, maghribMin: 1281,
  prayers: [prayer('fajr', 170), prayer('sunrise', 283), prayer('dhuhr', 783), prayer('asr', 1045), prayer('maghrib', 1281), prayer('isha', 15)],
};
const summer = calculateEgyptianPrayerTimes(
  { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 3, timeZone: 'Africa/Cairo' },
  new Date('2026-06-21T09:00:00Z'), 0
);
const SUMMER: Omit<HorizonInput, 'nowMin'> = {
  sunriseMin: summer.find((p) => p.id === 'sunrise')!.adhanMinutes,
  maghribMin: summer.find((p) => p.id === 'maghrib')!.adhanMinutes,
  prayers: summer,
};

describe('buildHorizon', () => {
  for (const [name, day] of Object.entries({ WINTER, SUMMER, NORTH })) {
    for (const ltr of [false, true]) {
      it(`keeps every mark, tick and the sun or moon inside the box all day (${name}, ltr ${ltr})`, () => {
        const out: string[] = [];
        for (let nowMin = 0; nowMin < 1440; nowMin++) {
          const h = buildHorizon({ ...day, nowMin, ltr });
          const inside = (x: number, y: number, r: number) => x >= r && x <= CLOCK_W - r && y >= r && y <= CLOCK_H - r;
          for (const m of h.marks) if (!inside(m.x, m.y, 5)) out.push(`${nowMin} ${m.id} ${m.x},${m.y}`);
          if (!inside(h.body.x, h.body.y, 9)) out.push(`${nowMin} body ${h.body.x},${h.body.y}`);
          for (const t of h.ticks) if (t.x < 0 || t.x > CLOCK_W) out.push(`${nowMin} tick ${t.x}`);
          if (/NaN|Infinity/.test(h.sky + h.rail + h.run)) out.push(`${nowMin} path`);
        }
        expect(out).toEqual([]);
      });
    }
  }

  it('shows five prayers by day and only Isha and Fajr by night', () => {
    const ids = (nowMin: number) => buildHorizon({ ...WINTER, nowMin }).marks.map((m) => m.id);
    expect(ids(860)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
    expect(ids(105)).toEqual(['fajr', 'isha']);
    expect(ids(1105)).toEqual(['fajr', 'isha']);
    expect(ids(318)).toHaveLength(5);
  });

  it('names the next prayer, past midnight too', () => {
    const next = (nowMin: number) => buildHorizon({ ...WINTER, nowMin }).next.id;
    expect([317, 318, 860, 882, 1104, 1105, 105].map(next)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'fajr', 'fajr']);
    expect(buildHorizon({ ...NORTH, nowMin: 5 })).toMatchObject({ night: false, next: { id: 'isha', minute: 15 } });
    expect(buildHorizon({ ...NORTH, nowMin: 20 })).toMatchObject({ night: true, next: { id: 'fajr' } });
  });

  it('follows the sky from dawn to night', () => {
    const phase = (nowMin: number) => buildHorizon({ ...WINTER, nowMin }).phase;
    expect([350, 430, 720, 1000, 1060, 1320, 60].map(phase)).toEqual(['dawn', 'rise', 'day', 'sunset', 'dusk', 'night', 'night']);
  });

  it('puts the sun on the horizon at sunrise and sunset and highest between them', () => {
    const y = (nowMin: number) => buildHorizon({ ...WINTER, nowMin }).body.y;
    expect(y(412)).toBeCloseTo(HORIZON_Y, 0);
    expect(y(1021)).toBeCloseTo(HORIZON_Y, 0);
    expect(y(716)).toBeLessThan(y(500));
    expect(y(340)).toBeGreaterThan(HORIZON_Y);
  });

  it('moves right to left in Arabic and left to right in English', () => {
    const x = (nowMin: number, ltr: boolean) => buildHorizon({ ...WINTER, nowMin, ltr }).body.x;
    expect(x(900, false)).toBeLessThan(x(600, false));
    expect(x(900, true)).toBeGreaterThan(x(600, true));
  });

  it('still draws when prayer times are missing', () => {
    const h = buildHorizon({ nowMin: 600, sunriseMin: 360, maghribMin: 1080, prayers: [] });
    expect(h.marks).toEqual([]);
    expect(h.sky).not.toMatch(/NaN/);
  });
});

describe('nearestMark', () => {
  it('picks the closest mark within reach only', () => {
    const { marks } = buildHorizon({ ...WINTER, nowMin: 860 });
    const asr = marks.find((m) => m.id === 'asr')!;
    expect(nearestMark(marks, asr.x + 4)?.id).toBe('asr');
    expect(nearestMark(marks, -80)).toBeNull();
  });
});

describe('moonPath', () => {
  it('lights the right side while waxing and the left while waning', () => {
    expect(moonPath(4, 6)).toContain('A6 6 0 0 1 0 6');
    expect(moonPath(22, 6)).toContain('A6 6 0 0 0 0 6');
    for (let day = 0; day <= 31; day++) expect(moonPath(day, 6)).not.toMatch(/NaN/);
  });
});
