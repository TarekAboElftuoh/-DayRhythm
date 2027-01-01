/** When a sun session may ring ahead of its start, and how long a hand-set noon session may last. */
import type { MinuteBlock } from './hardBlockShift';

/** The reminder's minute: `leadMinutes` early, but never inside a prayer, sleep or event block that precedes it. */
export function sunAlertMinute(startMin: number, leadMinutes: number, hardBlocks: MinuteBlock[] = []): number {
  let alert = Math.max(0, startMin - leadMinutes);
  for (const [from, to] of [...hardBlocks].sort((a, b) => a[0] - b[0])) {
    if (from <= alert && alert <= to) alert = Math.min(startMin, to + 1);
  }
  return alert;
}

/** Roughly the dose that reddens fair skin, in J/m2. */
const FAIR_BURN_DOSE = 200;
/** One UV index point delivers this many J/m2 a minute. */
const DOSE_PER_UV_MIN = 1.5;

/** Longest noon sitting before burning; `skinRatio` is the skin tone relative to fair skin. */
export const burnSafeMinutes = (uvIndex: number, skinRatio: number): number =>
  Math.max(1, Math.floor((FAIR_BURN_DOSE * skinRatio) / (DOSE_PER_UV_MIN * Math.max(1, uvIndex))));
