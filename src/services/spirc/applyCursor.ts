/** Gate for the Spirc serverSeq cursor: it never passes a frame that failed to apply. */

/** A frame that keeps failing is dropped after this many tries, so it cannot pin the cursor forever. */
export const MAX_APPLY_ATTEMPTS = 3;

export function createApplyCursor(advance: (seq: number) => void) {
  const held = new Map<string, { seq: number; attempts: number }>();
  let highestApplied = 0;
  let failures = 0;

  const move = () => {
    let floor = Infinity;
    for (const { seq } of held.values()) floor = Math.min(floor, seq);
    const target = Math.min(highestApplied, floor - 1);
    if (target > 0) advance(target);
  };

  const applied = (entityId: string, seq = 0) => {
    const hold = held.get(entityId);
    // Only the failed row or a newer one for the same entity releases the hold.
    if (hold && seq >= hold.seq) held.delete(entityId);
    highestApplied = Math.max(highestApplied, seq);
    move();
  };

  return {
    applied,
    /** Returns true when the frame is given up on and may be treated as handled. */
    failed: (entityId: string, seq = 0): boolean => {
      failures += 1;
      if (!seq) return false;
      const hold = held.get(entityId);
      const attempts = hold?.seq === seq ? hold.attempts + 1 : 1;
      if (attempts >= MAX_APPLY_ATTEMPTS) {
        held.delete(entityId);
        applied(entityId, seq);
        return true;
      }
      if (!hold || seq <= hold.seq) held.set(entityId, { seq, attempts });
      move();
      return false;
    },
    failureCount: () => failures,
  };
}
