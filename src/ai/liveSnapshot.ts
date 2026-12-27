/**
 * Compact live-state snapshot for Gemini (JSON, ~1.5k tokens core).
 * Features contribute slices via `registerSnapshotSlice`; `getLiveSnapshot` assembles them.
 */
import type { ChatRequestPayload } from '../services/gemini/config';

export interface SnapshotContext {
  payload: ChatRequestPayload;
  now: Date;
  todayIso: string;
}

export type SnapshotSliceFn = (ctx: SnapshotContext) => unknown;

interface SliceEntry {
  key: string;
  priority: number;
  fn: SnapshotSliceFn;
}

const slices = new Map<string, SliceEntry>();

/** Register (or replace) a slice. Lower priority number = emitted first / kept first under budget. */
export function registerSnapshotSlice(key: string, fn: SnapshotSliceFn, priority = 50): void {
  slices.set(key, { key, priority, fn });
}

export function unregisterSnapshotSlice(key: string): void {
  slices.delete(key);
}

/** ~4 chars/token heuristic; JSON of Arabic is a bit denser, so stay conservative. */
const DEFAULT_MAX_CHARS = 6000;

function isEmpty(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as object).length === 0;
  return false;
}

/**
 * Build the snapshot object. A throwing slice is skipped (never breaks chat).
 * Whole slices are dropped from the tail (lowest priority) when over the char budget.
 */
export function getLiveSnapshotObject(
  payload: ChatRequestPayload,
  opts?: { now?: Date; todayIso?: string; maxChars?: number }
): Record<string, unknown> {
  const now = opts?.now ?? new Date();
  const ctx: SnapshotContext = {
    payload,
    now,
    todayIso: opts?.todayIso ?? now.toISOString().slice(0, 10),
  };
  const ordered = [...slices.values()].sort((a, b) => a.priority - b.priority);
  const out: Record<string, unknown> = {};
  let size = 2;
  const budget = opts?.maxChars ?? DEFAULT_MAX_CHARS;
  for (const s of ordered) {
    let val: unknown;
    try {
      val = s.fn(ctx);
    } catch {
      continue;
    }
    if (isEmpty(val)) continue;
    const cost = s.key.length + JSON.stringify(val).length + 4;
    if (size + cost > budget) continue;
    out[s.key] = val;
    size += cost;
  }
  return out;
}

/** Compact JSON string, ready to embed in the system instruction. */
export function getLiveSnapshot(
  payload: ChatRequestPayload,
  opts?: { now?: Date; todayIso?: string; maxChars?: number }
): string {
  return JSON.stringify(getLiveSnapshotObject(payload, opts));
}
