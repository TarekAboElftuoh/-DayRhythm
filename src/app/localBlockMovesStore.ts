import type { SetStateAction } from 'react';
import type { LocalEventDetails } from '../engines/rhythm/localMoves';

type Times = Record<string, number>;
let moves: { starts: Times; durations: Times; details: Record<string, LocalEventDetails> } = { starts: {}, durations: {}, details: {} };
const listeners = new Set<() => void>();

export const localBlockMovesSnapshot = () => moves;

export function subscribeLocalBlockMoves(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function setTimes(field: 'starts' | 'durations', action: SetStateAction<Times>): void {
  const current = moves[field];
  const next = typeof action === 'function' ? action(current) : action;
  if (next === current) return;
  publish({ ...moves, [field]: next });
}

function publish(next: typeof moves): void {
  moves = next;
  for (const listener of listeners) listener();
}

export function setLocalEventDetails(key: string, details: LocalEventDetails): void {
  publish({ ...moves, details: { ...moves.details, [key]: details } });
}

export const setAutoPlacedBlockStarts = (action: SetStateAction<Times>) => setTimes('starts', action);
export const setAutoPlacedBlockDurations = (action: SetStateAction<Times>) => setTimes('durations', action);
