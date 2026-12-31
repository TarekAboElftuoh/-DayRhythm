import type { PrayerTimeItem } from '../../types/dayrhythm';

/**
 * Geometry of the desktop horizon clock. One smooth curve: up from sunrise to sunset, dipping just under the
 * horizon on both sides so Fajr and Isha sit on it too. After Isha the same drawing carries the moon from
 * sunset to the next sunrise. Pure numbers, reads prayer times only.
 */
export const CLOCK_W = 276;
export const CLOCK_H = 96;
export const HORIZON_Y = 64;
const PAD_X = 16;
const RISE_PX = 52;
const DIP_PX = 13;
const DAY = 1440;

export type SkyPhase = 'night' | 'dawn' | 'rise' | 'day' | 'sunset' | 'dusk';
export type PrayerMarkId = Exclude<PrayerTimeItem['id'], 'sunrise'>;

export interface HorizonMark {
  id: PrayerMarkId;
  /** Minute of day, as the engine gives it. */
  minute: number;
  x: number;
  y: number;
  state: 'past' | 'next' | 'coming';
}

export interface HorizonModel {
  night: boolean;
  phase: SkyPhase;
  body: { x: number; y: number };
  marks: HorizonMark[];
  /** Hour ticks on the horizon, every third one longer. */
  ticks: { x: number; long: boolean }[];
  sky: string;
  rail: string;
  run: string;
  next: { id: PrayerMarkId; minute: number };
}

const wrap = (min: number) => ((min % DAY) + DAY) % DAY;
const round = (n: number) => Math.round(n * 10) / 10;

export interface HorizonInput {
  nowMin: number;
  sunriseMin: number;
  maghribMin: number;
  prayers: readonly Pick<PrayerTimeItem, 'id' | 'adhanMinutes'>[];
  /** English reads left to right, so the sun crosses the other way. */
  ltr?: boolean;
}

export function buildHorizon({ nowMin, sunriseMin, maghribMin, prayers, ltr = false }: HorizonInput): HorizonModel {
  const list = prayers.filter((p): p is { id: PrayerMarkId; adhanMinutes: number } =>
    p.id !== 'sunrise' && Number.isFinite(p.adhanMinutes));
  const fajr = wrap(list.find((p) => p.id === 'fajr')?.adhanMinutes ?? sunriseMin - 90);
  // Everything is counted from Fajr, so a summer Isha past midnight still comes after Maghrib.
  const abs = (min: number) => fajr + wrap(min - fajr);
  const now = abs(Math.floor(nowMin));
  const sunrise = abs(sunriseMin);
  const sunset = Math.max(sunrise + 60, abs(maghribMin));
  const isha = Math.max(sunset, abs(list.find((p) => p.id === 'isha')?.adhanMinutes ?? maghribMin + 90));
  const night = now >= isha;

  const from = night ? sunset : sunrise;
  const to = night ? sunrise + DAY : sunset;
  const span = to - from;
  const pad = Math.max(span * 0.17, night ? 0 : Math.max(sunrise - fajr, isha - sunset) + span * 0.015);
  const lo = from - pad;
  const hi = to + pad;

  const xOf = (min: number) => {
    const p = (min - lo) / (hi - lo);
    return PAD_X + (ltr ? p : 1 - p) * (CLOCK_W - 2 * PAD_X);
  };
  const yOf = (min: number) => {
    const s = Math.sin((Math.PI * (min - from)) / span);
    return HORIZON_Y - (s > 0 ? RISE_PX * s : DIP_PX * Math.tanh((RISE_PX / DIP_PX) * s));
  };
  const curve = (a: number, b: number) => {
    const points: string[] = [];
    for (let i = 0; i <= 48; i++) {
      const min = a + ((b - a) * i) / 48;
      points.push(`${round(xOf(min))} ${round(yOf(min))}`);
    }
    return `M${points.join('L')}`;
  };

  const ordered = list
    .map((p) => ({ id: p.id, minute: wrap(p.adhanMinutes), at: abs(p.adhanMinutes) }))
    .sort((a, b) => a.at - b.at);
  const upcoming = ordered.find((p) => p.at > now) ?? ordered[0] ?? { id: 'fajr' as const, minute: fajr };
  const marks = ordered.flatMap<HorizonMark>((p) => {
    // The night drawing starts at sunset: it holds Isha and the coming Fajr, never a daytime prayer.
    if (night && p.id !== 'isha' && p.id !== 'fajr') return [];
    const at = night && p.id === 'fajr' ? p.at + DAY : p.at;
    const state = at <= now ? 'past' : p.id === upcoming.id ? 'next' : 'coming';
    return [{ id: p.id, minute: p.minute, x: round(xOf(at)), y: round(yOf(at)), state }];
  });

  const ticks: HorizonModel['ticks'] = [];
  for (let min = Math.ceil(lo / 60) * 60; min <= hi; min += 60) {
    ticks.push({ x: round(xOf(min)), long: min % 180 === 0 });
  }

  return {
    night,
    phase: skyPhase(now, sunrise, sunset, night),
    body: { x: round(xOf(now)), y: round(yOf(now)) },
    marks,
    ticks,
    sky: `${curve(from, to)}Z`,
    rail: curve(lo, hi),
    run: curve(lo, now),
    next: { id: upcoming.id, minute: upcoming.minute },
  };
}

function skyPhase(now: number, sunrise: number, sunset: number, night: boolean): SkyPhase {
  if (night) return 'night';
  if (now < sunrise) return 'dawn';
  if (now < sunrise + 70) return 'rise';
  if (now < sunset - 80) return 'day';
  return now < sunset + 8 ? 'sunset' : 'dusk';
}

/** The mark closest to a pointer, or null when none is near. */
export function nearestMark(marks: readonly HorizonMark[], x: number, reach = 22): HorizonMark | null {
  let best: HorizonMark | null = null;
  for (const mark of marks) {
    const gap = Math.abs(mark.x - x);
    if (gap <= reach && (!best || gap < Math.abs(best.x - x))) best = mark;
  }
  return best;
}

/** Lit part of the moon for a Hijri day, around 0 0: waxing is lit on the right, waning on the left. */
export function moonPath(hijriDay: number, r: number): string {
  const f = (Math.min(29.5, Math.max(1, hijriDay || 15)) - 0.5) / 29.53;
  const waxing = f < 0.5;
  const k = Math.cos(2 * Math.PI * f);
  return `M0 ${-r}A${r} ${r} 0 0 ${waxing ? 1 : 0} 0 ${r}A${(Math.abs(k) * r).toFixed(2)} ${r} 0 0 ${waxing === k > 0 ? 0 : 1} 0 ${-r}Z`;
}
