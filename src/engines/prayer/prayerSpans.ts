// Canonical prayer span model shared by Dashboard, Timeline Grid, and Habit Dial.
// Type-only imports of domain types to keep this module cycle-free like prayerWindows.ts.
import type { PrayerTimeItem } from '../../types/dayrhythm';
import type { LifeProfile } from '../../types/rhythm/profile';
import { prayerPreBuffer } from './prayerGuard';
import { resolvePrayerWindows, type PrayerWindowProfile } from './prayerWindows';

export type PrayerSpanProfile = PrayerWindowProfile & Partial<Pick<LifeProfile, 'adhanLeadMinutes'>>;

export interface PrayerSpan {
  id: PrayerTimeItem['id'];
  nameAr: string;
  /** Adhan minute; 1440+ for tonight's post-midnight Isha. */
  adhan: number;
  /** Protected pre-adhan guard start (`adhan - prayerPreBuffer(profile)`). Never printed as a prayer time. */
  guardFrom: number;
  /** End of after-Adhan prayer window (capped at the next obligatory Adhan). */
  end: number;
  /** User alert minute (`p.alarmMinutes`). */
  alarm: number;
  /** Duration of the after-Adhan prayer window (`end - adhan`). */
  afterAdhanMin: number;
}

/** Resolve all obligatory prayer spans for a day from one single source of truth. */
export function prayerSpans(
  prayers: PrayerTimeItem[],
  profile: PrayerSpanProfile | undefined,
  weekday: number | undefined
): PrayerSpan[] {
  const guard = prayerPreBuffer(profile);
  return resolvePrayerWindows(prayers, profile, weekday).map((w) => ({
    id: w.prayer.id,
    nameAr: w.prayer.nameAr,
    adhan: w.startMin,
    guardFrom: w.startMin - guard,
    end: w.endMin,
    alarm: w.prayer.alarmMinutes,
    afterAdhanMin: w.durationMin,
  }));
}

/** Fold an unbounded minute interval `[from, to]` into `[0, 1440]` pieces across midnight. */
export function foldSpan(from: number, to: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const shift of [-1440, 0, 1440]) {
    const start = Math.max(0, from + shift);
    const end = Math.min(1440, to + shift);
    if (end > start) out.push([start, end]);
  }
  return out;
}

/**
 * First guard minute not covered by a rest span (sleep tail, tonight's sleep, Suhoor, post-Fajr, qailulah),
 * never advancing past `span.adhan`. Display-only for the timeline grid; collision walls keep full `guardFrom`.
 */
export function shownGuardFrom(
  span: Pick<PrayerSpan, 'guardFrom' | 'adhan'>,
  rest: ReadonlyArray<readonly [number, number]>
): number {
  for (let m = span.guardFrom; m < span.adhan; m += 1) {
    const dayMin = ((m % 1440) + 1440) % 1440;
    if (!rest.some(([s, e]) => dayMin >= s && dayMin < e)) return m;
  }
  return span.adhan;
}
