import type { SetStateAction } from 'react';
import type { LocalEventDetails } from '../engines/rhythm/localMoves';

type Times = Record<string, number>;

/** Snoozed events keep today's new start after a reload: the alarm set for it would otherwise be cancelled. */
export const DEFERRED_STARTS_KEY = 'dr.deferredBlockStarts.v1';
const KEEP_MS = 2 * 86_400_000;

function loadDeferred(): Times {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DEFERRED_STARTS_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object') return {};
    // Keys are `${date}|${blockId}`.
    return Object.fromEntries(Object.entries(raw).filter(([key, start]) =>
      Number.isFinite(start) && Date.parse(key.slice(0, 10)) > Date.now() - KEEP_MS));
  } catch { return {}; }
}

function saveDeferred(next: Times): void {
  deferred = next;
  try { localStorage.setItem(DEFERRED_STARTS_KEY, JSON.stringify(next)); } catch { /* memory still holds it */ }
}

let deferred: Times = loadDeferred();
let moves: { starts: Times; durations: Times; details: Record<string, LocalEventDetails> } = { starts: { ...deferred }, durations: {}, details: {} };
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
  if (field === 'starts') {
    // A later drag, or a Google save, replaces the deferred start.
    const kept = Object.entries(deferred).filter(([key, start]) => next[key] === start);
    if (kept.length !== Object.keys(deferred).length) saveDeferred(Object.fromEntries(kept));
  }
  publish({ ...moves, [field]: next });
}

function publish(next: typeof moves): void {
  moves = next;
  for (const listener of listeners) listener();
}

export function setLocalEventDetails(key: string, details: LocalEventDetails): void {
  publish({ ...moves, details: { ...moves.details, [key]: details } });
}

export function setDeferredBlockStart(key: string, startMin: number): void {
  saveDeferred({ ...loadDeferred(), [key]: startMin });
  publish({ ...moves, starts: { ...moves.starts, [key]: startMin } });
}

export const setAutoPlacedBlockStarts = (action: SetStateAction<Times>) => setTimes('starts', action);
export const setAutoPlacedBlockDurations = (action: SetStateAction<Times>) => setTimes('durations', action);
