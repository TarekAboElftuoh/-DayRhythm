// Legacy "معها" (a plain sun-session anchor, merged into the sun alert) becomes a "بعد" link with its own alert.
import type { DynamicHabitAnchor, HabitMagnet } from '../../types/dayrhythm';
import { isSunAnchor, SUN_START_TO_END } from './sunAnchors';

export const SUN_MIGRATION_GAP_MIN = 1;

export interface SunMigrationFields {
  anchor: DynamicHabitAnchor;
  magnet?: HabitMagnet;
  fixedTime24?: string;
}

/** Idempotent: the result carries a magnet and an end anchor, so it never matches again. */
export function migrateSunHabit({ anchor, magnet, fixedTime24 }: SunMigrationFields): Pick<SunMigrationFields, 'anchor' | 'magnet'> {
  if (magnet || fixedTime24 || !isSunAnchor(anchor)) return { anchor, magnet };
  return {
    // Same backup anchor a fresh "بعد" link saves (magnetBackupAnchor).
    anchor: SUN_START_TO_END[anchor],
    magnet: { period: anchor, edge: 'after', offsetMin: SUN_MIGRATION_GAP_MIN },
  };
}
