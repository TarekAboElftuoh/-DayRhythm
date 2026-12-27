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

  const intervals: SanctuaryInterval[] = [
    ...resolvePrayerWindows(prayers, prayerProfile, weekdayOfIso(dateKey)).map((w) => ({
      kind: 'prayer' as const,
      labelAr: `صلاة ${w.prayer.nameAr}`,
      startMin: w.startMin,
      endMin: w.endMin,
    })),
    ...buildSleepIntervals(bedtimeMin, wakeMin),
  ];

  let earliest: SanctuaryInterval | null = null;
  for (const interval of intervals) {
    if (interval.endMin <= interval.startMin) continue;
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
