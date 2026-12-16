import { describe, expect, it } from 'vitest';
import type { GeoLocation } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../../engines/rhythm/constants';
import { buildDayContext } from '../../../engines/rhythm/dayContext';
import { buildDialSectorRuns, buildDialSectors } from './habitDialMath';
import { dialAnchorAt } from './radialDialMath';

const city = (id: string, lat: number, lng: number, tzOffsetHours: number, timeZone: string): GeoLocation =>
  ({ id, nameAr: id, nameEn: id, lat, lng, tzOffsetHours, timeZone });
const MANSOURA = city('mansoura', 31.0409, 31.3785, 2, 'Africa/Cairo');
const LONDON = city('london', 51.5074, -0.1278, 0, 'Europe/London');
const CITIES = [
  MANSOURA, LONDON, city('newyork', 40.7128, -74.006, -5, 'America/New_York'),
  city('stockholm', 59.3293, 18.0686, 1, 'Europe/Stockholm'), city('sydney', -33.8688, 151.2093, 10, 'Australia/Sydney'),
];
const profile = { ...DEFAULT_LIFE_PROFILE, workEnabled: false };
const dayOf = (iso: string, location: GeoLocation) =>
  buildDayContext({ iso, location, timeZone: location.timeZone!, profile });

function violations(iso: string, location: GeoLocation): string[] {
  const { prayers, plan } = dayOf(iso, location);
  const sectors = buildDialSectors(buildDialSectorRuns(prayers, plan), prayers, plan, profile, 15);
  const out: string[] = [];
  const seen = new Array<number>(1440).fill(0);
  for (const s of sectors) {
    for (let m = s.start; m < s.end; m += 5) {
      seen[m % 1440] += 1;
      if (dialAnchorAt(m % 1440, prayers, plan) !== s.key) out.push(`${s.key} minute ${m}`);
    }
    if (s.rep < 0 || s.rep >= 1440 || dialAnchorAt(s.rep, prayers, plan) !== s.key) out.push(`${s.key} rep ${s.rep}`);
    if (s.end - s.start >= 1440) out.push(`${s.key} full ring`);
  }
  if (seen.some((n, m) => m % 5 === 0 && n !== 1)) out.push('gap or overlap');
  for (const key of new Set(sectors.map((s) => s.key))) {
    if (sectors.filter((s) => s.key === key && s.primary).length !== 1) out.push(`${key} primary count`);
  }
  return out.map((v) => `${location.id} ${iso} ${v}`);
}

describe('dial sector runs', () => {
  it('are disjoint, cover the day and carry one icon per period', () => {
    const days = [violations('2026-12-16', MANSOURA), violations('2026-05-22', LONDON)];
    for (const c of CITIES) {
      for (let month = 1; month <= 12; month++) days.push(violations(`2026-${String(month).padStart(2, '0')}-01`, c));
    }
    expect(days.flat()).toEqual([]);
  });

  it('keeps the after-isha icon on the evening arc, away from noon', () => {
    const { prayers, plan } = dayOf('2026-12-16', MANSOURA);
    const icon = buildDialSectors(buildDialSectorRuns(prayers, plan), prayers, plan, profile, 15)
      .find((s) => s.key === 'after-isha' && s.primary)!;
    const isha = prayers.find((p) => p.id === 'isha')!.adhanMinutes;
    const mid = (icon.start + icon.end) / 2;
    expect(mid).toBeGreaterThan(isha - 5);
    expect(mid).toBeLessThan(1440);
  });
});
