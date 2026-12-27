/** In-memory moves of schedule blocks that are not written to Google, keyed per day. Pure. */

export interface LocalEventDetails { title: string; description: string }

export interface LocalMoves {
  details?: Readonly<Record<string, LocalEventDetails>>;
  starts: Record<string, number>;
  durations: Record<string, number>;
  unplaced: Record<string, boolean>;
}

export const localMoveKey = (dateIso: string, blockId: string): string => `${dateIso}|${blockId}`;

/** `blocks` as they should show on `dateIso`; moves made for other days are ignored. */
export function applyLocalMoves<B extends { id: string; startMin: number; durationMin: number }>(
  blocks: B[],
  dateIso: string,
  moves: LocalMoves | undefined,
  bedtimeMin: number
): B[] {
  if (!moves) return blocks;
  return blocks.map((b) => {
    const key = localMoveKey(dateIso, b.id);
    const details = moves.details?.[key];
    const startMin = moves.unplaced[key] ? bedtimeMin : moves.starts[key];
    const durationMin = moves.unplaced[key] ? undefined : moves.durations[key];
    if (!details && typeof startMin !== 'number' && typeof durationMin !== 'number') return b;
    return {
      ...b,
      ...(details && { categoryAr: details.title, description: details.description }),
      ...(typeof startMin === 'number' ? { startMin } : {}),
      ...(typeof durationMin === 'number' ? { durationMin } : {}),
    };
  });
}
