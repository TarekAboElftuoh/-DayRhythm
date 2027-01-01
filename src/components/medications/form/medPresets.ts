import { wrap1440 } from '../../../engines/rhythm/constants';
import type { MedAnchorRef } from '../../../types/dayrhythm';
import { findLockedAt, minToT24, t24ToMin, type MedLockedInterval } from '../../dashboard/medLockedAnchors';
import { addFixedDose, addLinkedDose, LINK_OFFSET, nearestFree, type DoseEnv, type Doses } from './doseEdits';

export type MedPresetId = 'once' | 'twice' | 'every8' | 'prayers' | 'sleep' | 'custom';

export const PRAYER_REFS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type PrayerDoseRef = (typeof PRAYER_REFS)[number];
export const isPrayerRef = (ref: MedAnchorRef): ref is PrayerDoseRef => (PRAYER_REFS as readonly string[]).includes(ref);

const NONE: Doses = { times24: [], doseAnchors: {} };
const EIGHT_HOURS = 480;
const MORNING = 480;
const fixed = (minutes: number[]): Doses => ({ times24: minutes.map(minToT24), doseAnchors: {} });
const every8From = (start: number) => [0, 1, 2].map((i) => wrap1440(start + i * EIGHT_HOURS));

/** A dose holds 15 minutes, as in the conflict check. */
const DOSE_END = 14;

/** The start nearest 6:00 that keeps all three doses out of prayers and sleep; null when no start does. */
export function every8Start(locked: MedLockedInterval[]): number | null {
  // First a start with room for the whole dose, then one where only the ringing minute is free.
  for (const end of [DOSE_END, 0]) {
    const fits = (min: number) => !findLockedAt(min, locked) && !findLockedAt(wrap1440(min + end), locked);
    for (let d = 0; d <= EIGHT_HOURS / 2; d += 5) {
      const start = [360 + d, 360 - d].find((candidate) => every8From(candidate).every(fits));
      if (start !== undefined) return start;
    }
  }
  return null;
}

/** Three doses over the waking day, for nights too long to keep 8 hours between them. */
export function spreadThree({ ctx, locked }: DoseEnv): Doses {
  const wake = ctx.plan.dayStartMin;
  const awake = wrap1440(ctx.plan.bedtimeMin - wake);
  const taken = new Set<number>();
  for (const at of [30, awake / 2, awake - 30]) {
    taken.add(nearestFree(Math.round(wrap1440(wake + at) / 5) * 5 % 1440, locked, taken));
  }
  return fixed([...taken]);
}

/** The times a preset fills in. `custom` keeps what is there. Never sets a minimum interval: that is the prescription's. */
export function buildPreset(id: MedPresetId, current: Doses, env: DoseEnv): Doses {
  const { ctx, locked } = env;
  switch (id) {
    case 'once': return fixed([nearestFree(MORNING, locked)]);
    case 'twice': {
      const morning = nearestFree(MORNING, locked);
      return fixed([morning, nearestFree(wrap1440(morning + 720), locked, new Set([morning]))]);
    }
    case 'every8': return fixed(every8From(every8Start(locked) ?? 360));
    case 'prayers':
      return (['dhuhr', 'maghrib'] as const).reduce(
        (doses, ref) => addLinkedDose(doses, { ref, edge: 'after', offsetMin: LINK_OFFSET }, ctx), NONE);
    case 'sleep': return addLinkedDose(NONE, { ref: 'sleep', edge: 'before', offsetMin: LINK_OFFSET }, ctx);
    case 'custom': return current.times24.length ? current : addFixedDose(NONE, env);
  }
}

/** The preset is not stored: an edited medicine reads it back from its doses. */
export function detectPreset({ times24, doseAnchors }: Doses): MedPresetId | null {
  if (!times24.length) return null;
  const anchors = times24.flatMap((key) => doseAnchors[key] ?? []);
  if (!anchors.length) {
    if (times24.length === 1) return 'once';
    if (times24.length === 2) return 'twice';
    const [a, b, c] = times24.map((key) => t24ToMin(key) ?? 0).sort((x, y) => x - y);
    return times24.length === 3 && b - a === EIGHT_HOURS && c - b === EIGHT_HOURS ? 'every8' : 'custom';
  }
  if (anchors.length < times24.length) return 'custom';
  if (anchors.length === 1 && anchors[0].ref === 'sleep') return 'sleep';
  const simple = anchors.every((a) => isPrayerRef(a.ref) && a.edge === anchors[0].edge)
    && new Set(anchors.map((a) => a.ref)).size === anchors.length;
  return simple ? 'prayers' : 'custom';
}
