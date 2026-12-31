import type { ActiveSanctuaryState, PrayerTimeItem } from '../../types/dayrhythm';
import { resolvePrayerWindows, weekdayOfIso, type PrayerWindowProfile } from '../prayer/prayerWindows';

export interface FocusSanctuaryConflict {
  kind: 'prayer' | 'sleep';
  labelAr: string;
  windowStartMin: number;
  windowEndMin: number;
  minutesUntilStart: number;
  canShortenToFit: boolean;
  shortenedMinutes: number;
  resumeAfterMin: number;
}

export interface CheckFocusSanctuaryParams {
  startMin: number;
  plannedMinutes: number;
  dateKey: string;
  prayers: PrayerTimeItem[];
  prayerProfile: PrayerWindowProfile | undefined;
  bedtimeMin: number;
  wakeMin: number;
  /** The user ended the current silence early: the window already under way no longer counts. */
  ignoreCurrent?: boolean;
}

interface SanctuaryInterval {
  kind: 'prayer' | 'sleep';
  labelAr: string;
  startMin: number;
  endMin: number;
}

export function isBlockingFocusSanctuary(type: ActiveSanctuaryState['type']): boolean {
  return type === 'prayer' || type === 'sleep';
}

function buildSleepIntervals(bedtimeMin: number, wakeMin: number): SanctuaryInterval[] {
  const bed = ((bedtimeMin % 1440) + 1440) % 1440;
  const wake = ((wakeMin % 1440) + 1440) % 1440;
  if (bed === wake) return [];
  if (bed > wake) {
    return [
      { kind: 'sleep', labelAr: 'فترة النوم', startMin: 0, endMin: wake },
      { kind: 'sleep', labelAr: 'فترة النوم', startMin: bed, endMin: wake + 1440 },
    ];
  }
  return [
    { kind: 'sleep', labelAr: 'فترة النوم', startMin: bed, endMin: wake },
    { kind: 'sleep', labelAr: 'فترة النوم', startMin: bed + 1440, endMin: wake + 1440 },
  ];
}

type SanctuaryDay = Pick<CheckFocusSanctuaryParams, 'dateKey' | 'prayers' | 'prayerProfile' | 'bedtimeMin' | 'wakeMin'>;

function sanctuaryIntervals({ dateKey, prayers, prayerProfile, bedtimeMin, wakeMin }: SanctuaryDay): SanctuaryInterval[] {
  return [
    ...resolvePrayerWindows(prayers, prayerProfile, weekdayOfIso(dateKey)).map((w) => ({
      kind: 'prayer' as const,
      labelAr: `صلاة ${w.prayer.nameAr}`,
      startMin: w.startMin,
      endMin: w.endMin,
    })),
    ...buildSleepIntervals(bedtimeMin, wakeMin),
  ];
}

/** Minutes since the prayer or sleep window around `nowMin` opened; 0 outside every window. */
export function sanctuaryMinutesIn(p: SanctuaryDay & { nowMin: number }): number {
  const inside = sanctuaryIntervals(p).filter((i) => p.nowMin >= i.startMin && p.nowMin < i.endMin);
  // A sleep slice that starts at midnight began the evening before.
  return Math.max(0, ...inside.map((i) => (i.kind === 'sleep' && i.startMin === 0 && p.bedtimeMin % 1440 > p.wakeMin
    ? p.nowMin + 1440 - (p.bedtimeMin % 1440) : p.nowMin - i.startMin)));
}

/**
 * Checks whether `[startMin, startMin + plannedMinutes)` collides with any prayer or sleep
 * sanctuary window. Reads `adhanMinutes` and `prayerDurations` without mutating them.
 */
export function checkFocusSanctuaryConflict(
  params: CheckFocusSanctuaryParams
): FocusSanctuaryConflict | null {
  const { startMin, plannedMinutes, dateKey, prayers, prayerProfile, bedtimeMin, wakeMin } = params;
  const duration = Math.max(1, Math.round(plannedMinutes));
  const sessionStart = ((startMin % 1440) + 1440) % 1440;
  const sessionEnd = sessionStart + duration;

  const intervals = sanctuaryIntervals({ dateKey, prayers, prayerProfile, bedtimeMin, wakeMin });
  let earliest: SanctuaryInterval | null = null;
  for (const interval of intervals) {
    if (interval.endMin <= interval.startMin) continue;
    if (params.ignoreCurrent && sessionStart >= interval.startMin && sessionStart < interval.endMin) continue;
    if (sessionStart < interval.endMin && sessionEnd > interval.startMin) {
      if (!earliest || interval.startMin < earliest.startMin) {
        earliest = interval;
      }
    }
  }

  if (!earliest) return null;
  const minutesUntilStart = Math.max(0, Math.floor(earliest.startMin - sessionStart));
  const canShortenToFit = minutesUntilStart >= 5;

  return {
    kind: earliest.kind,
    labelAr: earliest.labelAr,
    windowStartMin: earliest.startMin % 1440,
    windowEndMin: earliest.endMin % 1440,
    minutesUntilStart,
    canShortenToFit,
    shortenedMinutes: canShortenToFit ? minutesUntilStart : 0,
    resumeAfterMin: ((earliest.endMin % 1440) + 1440) % 1440,
  };
}
