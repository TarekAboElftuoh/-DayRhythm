/** Block ids already dealt with today. Ids like `prayer_fajr` repeat daily, so the set empties when the day changes. */
import { todayStamp } from './completedStore';

class DayScopedSet extends Set<string> {
  private day = todayStamp();
  /** Start minute of a closed calendar card: the event keeps its id when it moves. */
  readonly closedAt = new Map<string, number>();

  private roll(): void {
    const today = todayStamp();
    if (today === this.day) return;
    this.day = today;
    this.clear();
  }
  override add(id: string): this {
    this.roll?.();
    this.closedAt?.delete(id);
    return super.add(id);
  }
  override has(id: string): boolean {
    this.roll();
    return super.has(id);
  }
  override delete(id: string): boolean {
    this.closedAt.delete(id);
    return super.delete(id);
  }
  override clear(): void {
    this.closedAt.clear();
    super.clear();
  }
}

export const createAcknowledgedSet = (): Set<string> => new DayScopedSet();

/** A card closed unfinished. Other ids ignore the minute: their alarm time differs from the block's start. */
export function acknowledgeClosedCard(set: Set<string>, blockId: string, occurrenceKey?: string): void {
  set.add(blockId);
  const minute = blockId.startsWith('gcal_') ? occurrenceKey?.match(/_(\d+)$/)?.[1] : undefined;
  if (minute && set instanceof DayScopedSet) set.closedAt.set(blockId, Number(minute));
}

export function isAcknowledged(set: Set<string>, blockId: string, startMin: number): boolean {
  if (!set.has(blockId)) return false;
  const closedAt = set instanceof DayScopedSet ? set.closedAt.get(blockId) : undefined;
  return closedAt === undefined || closedAt === startMin;
}
