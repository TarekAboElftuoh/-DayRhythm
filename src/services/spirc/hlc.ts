/**
 * Hybrid Logical Clock + opId helpers for Spirc v2 entity sync.
 * HLC packs into one integer (< 2^53) so it rides the existing `lamport_seq` wire field
 * and the server's lamportWins comparison stays valid.
 */

export const HLC_LOGICAL_RANGE = 1000;
export const OP_DEDUPE_CAPACITY = 500;
/** A peer's clock may run this far ahead of ours; anything later is treated as a wrong clock. */
export const MAX_CLOCK_SKEW_MS = 5 * 60_000;
/** v1 frames carry plain ms, v2 carry a packed HLC. No real ms value gets near this. */
const PACKED_HLC_MIN = 1e14;

export function packHlc(wallMs: number, logical: number): number {
  return Math.floor(wallMs) * HLC_LOGICAL_RANGE + logical;
}

export function unpackHlc(hlc: number): { wallMs: number; logical: number } {
  const wallMs = Math.floor(hlc / HLC_LOGICAL_RANGE);
  return { wallMs, logical: hlc - wallMs * HLC_LOGICAL_RANGE };
}

/**
 * A remote stamp too far in the future becomes "now". The frame is still delivered, but it cannot drag our clock
 * forward or outrank every later edit.
 */
export function clampFutureStamp(stamp: number, nowMs = Date.now()): number {
  const scale = stamp >= PACKED_HLC_MIN ? HLC_LOGICAL_RANGE : 1;
  return Math.floor(stamp / scale) > nowMs + MAX_CLOCK_SKEW_MS ? nowMs * scale : stamp;
}

/** Any stamp as plain ms, the v1 scale. Native frames can carry a packed HLC in a v1 field. */
export function stampToMs(stamp: number): number {
  return stamp >= PACKED_HLC_MIN ? Math.floor(stamp / HLC_LOGICAL_RANGE) : stamp;
}

/** LWW: true when incoming beats local. Ties on the HLC break by clientId (matches server lamportWins). */
export function hlcWins(localHlc: number, localClientId: string, incomingHlc: number, incomingClientId: string): boolean {
  if (incomingHlc > localHlc) return true;
  if (incomingHlc < localHlc) return false;
  return incomingClientId > localClientId;
}

export interface HybridLogicalClock {
  /** Local event / send: max(local, now) with logical counter. */
  tick: () => number;
  /** Receive: max(local, remote, now) with logical counter. */
  recv: (remoteHlc: number) => number;
  peek: () => number;
}

export function createHlc(now: () => number = Date.now): HybridLogicalClock {
  let wall = 0;
  let logical = 0;
  const advance = (candidateWall: number, candidateLogical: number) => {
    wall = candidateWall;
    logical = candidateLogical;
    if (logical >= HLC_LOGICAL_RANGE) {
      wall += 1;
      logical = 0;
    }
    return packHlc(wall, logical);
  };
  return {
    tick: () => {
      const phys = now();
      return phys > wall ? advance(phys, 0) : advance(wall, logical + 1);
    },
    recv: (remoteHlc) => {
      const phys = now();
      const remote = unpackHlc(remoteHlc);
      const r = remote.wallMs > phys + MAX_CLOCK_SKEW_MS ? { wallMs: phys, logical: 0 } : remote;
      const maxWall = Math.max(wall, r.wallMs, phys);
      if (maxWall === wall && maxWall === r.wallMs) return advance(maxWall, Math.max(logical, r.logical) + 1);
      if (maxWall === wall) return advance(maxWall, logical + 1);
      if (maxWall === r.wallMs) return advance(maxWall, r.logical + 1);
      return advance(maxWall, 0);
    },
    peek: () => packHlc(wall, logical),
  };
}

export function createOpId(clientId: string, hlc: number): string {
  return `${clientId.slice(-6)}_${hlc.toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
}

/** Fixed-size ring: remembers the last N opIds. `check` returns true if already seen, else records it. */
export class OpIdRing {
  private readonly set = new Set<string>();
  private readonly ring: string[];
  private head = 0;
  constructor(private readonly capacity = OP_DEDUPE_CAPACITY) {
    this.ring = new Array<string>(capacity).fill('');
  }
  check(opId: string): boolean {
    if (!opId) return false;
    if (this.set.has(opId)) return true;
    const evicted = this.ring[this.head];
    if (evicted) this.set.delete(evicted);
    this.ring[this.head] = opId;
    this.set.add(opId);
    this.head = (this.head + 1) % this.capacity;
    return false;
  }
  has(opId: string): boolean {
    return this.set.has(opId);
  }
  get size(): number {
    return this.set.size;
  }
}

/** Per-entity version (HLC + writer) used to reject stale incoming frames. Tombstones are kept as versions. */
export class EntityVersionMap {
  private readonly map = new Map<string, { hlc: number; clientId: string }>();
  isStale(entityId: string, hlc: number, clientId: string): boolean {
    const cur = this.map.get(entityId);
    return cur ? !hlcWins(cur.hlc, cur.clientId, hlc, clientId) : false;
  }
  /** Records the version if it wins; returns whether it did. */
  accept(entityId: string, hlc: number, clientId: string): boolean {
    if (this.isStale(entityId, hlc, clientId)) return false;
    this.map.set(entityId, { hlc, clientId });
    return true;
  }
  get(entityId: string): { hlc: number; clientId: string } | undefined {
    return this.map.get(entityId);
  }
}
