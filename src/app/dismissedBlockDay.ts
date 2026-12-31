/** Which day's block a remote dismissal completes, or null when it only silences a card. */
import { todayStamp } from '../utils/completedStore';

/** These remove the block; they do not finish it. */
const REMOVALS = new Set(['block_deleted', 'event_deleted']);

export function dismissedBlockDay(action: string | undefined, occurrenceKey: string | undefined): string | null {
  if (action && REMOVALS.has(action)) return null;
  // A replayed signal can be days old, so the key's own date wins over "today".
  return occurrenceKey?.match(/_(\d{4}-\d{2}-\d{2})_\d+$/)?.[1] ?? todayStamp();
}
