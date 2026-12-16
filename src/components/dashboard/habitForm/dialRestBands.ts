import { buildLockedIntervalsAndBlocks } from '../../../engines/rhythm/timelineIntervals';
import { morningSleepStart } from '../../../engines/rhythm/sleepHabitWindow';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../../types/dayrhythm';

/** `to` runs past 1440 only for the night joined across midnight; arcs need it unwrapped. */
export type DialRestBand = { kind: 'sleep' | 'rest' | 'suhoor'; from: number; to: number };

/** Sleep, Suhoor and rest bands of the dial: the timeline's own non-prayer walls, never invented. */
export function dialRestBands(
  prayers: PrayerTimeItem[], plan: DailyRhythmPlan, profile: LifeProfile, weekday: number | undefined,
): DialRestBand[] {
  const bands = buildLockedIntervalsAndBlocks(prayers, plan, profile, weekday).collisionIntervals.flatMap((i): DialRestBand[] => {
    if (i.kind === 'prayer' || i.endMin <= i.startMin) return [];
    const kind = i.kind === 'sleep' ? 'sleep' : i.kind === 'suhoor' ? 'suhoor' : 'rest';
    return [{ kind, from: i.startMin, to: i.endMin }];
  });
  // One night across midnight only when this morning's tail starts at 00:00; else 00:00 -> tail is awake time.
  if (morningSleepStart(plan) !== 0) return bands;
  const tail = bands.find((b) => b.kind === 'sleep' && b.from === 0);
  const night = bands.find((b) => b.kind === 'sleep' && b.to === 1440 && b !== tail);
  if (!tail || !night) return bands;
  return bands.flatMap((b) => (b === tail ? [] : b === night ? [{ ...night, to: 1440 + tail.to }] : [b]));
}
