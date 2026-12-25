import { describe, expect, it } from 'vitest';
import {
  EntityVersionMap,
  HLC_LOGICAL_RANGE,
  MAX_CLOCK_SKEW_MS,
  OpIdRing,
  clampFutureStamp,
  createHlc,
  createOpId,
  hlcWins,
  packHlc,
  unpackHlc,
} from './hlc';
import { lamportWins } from './codec';

describe('HLC ordering', () => {
  it('packs/unpacks and stays below 2^53', () => {
    const h = packHlc(1_900_000_000_000, 999);
    expect(h).toBeLessThan(Number.MAX_SAFE_INTEGER);
    expect(unpackHlc(h)).toEqual({ wallMs: 1_900_000_000_000, logical: 999 });
  });

  it('tick is strictly monotonic even when the wall clock stalls or goes back', () => {
    let now = 1000;
    const clock = createHlc(() => now);
    const a = clock.tick();
    const b = clock.tick();
    now = 500; // clock regression
    const c = clock.tick();
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
  });

  it('logical counter overflow carries into the wall component', () => {
    const clock = createHlc(() => 1000);
    let last = 0;
    for (let i = 0; i < HLC_LOGICAL_RANGE + 5; i++) {
      const next = clock.tick();
      expect(next).toBeGreaterThan(last);
      last = next;
    }
    expect(unpackHlc(last).wallMs).toBeGreaterThan(1000);
  });

  it('recv = max(local, remote, now) and always lands after both', () => {
    const clock = createHlc(() => 1000);
    const local = clock.tick();
    const remote = packHlc(5000, 7);
    const merged = clock.recv(remote);
    expect(merged).toBeGreaterThan(remote);
    expect(merged).toBeGreaterThan(local);
    expect(unpackHlc(merged)).toEqual({ wallMs: 5000, logical: 8 });
    // next local event still moves forward past the remote wall
    expect(clock.tick()).toBeGreaterThan(merged);
  });

  it('recv with an old remote keeps local progress', () => {
    const clock = createHlc(() => 9000);
    const local = clock.tick();
    expect(clock.recv(packHlc(10, 0))).toBeGreaterThan(local);
  });
});

describe('future clock clamp', () => {
  const now = 1_900_000_000_000;
  const nextYear = now + 365 * 86_400_000;

  it('keeps stamps up to 5 minutes ahead and pulls later ones back to now, on both scales', () => {
    const edge = now + MAX_CLOCK_SKEW_MS;
    expect(clampFutureStamp(edge, now)).toBe(edge);
    expect(clampFutureStamp(edge + 1, now)).toBe(now);
    expect(clampFutureStamp(packHlc(edge, 999), now)).toBe(packHlc(edge, 999));
    expect(clampFutureStamp(packHlc(edge + 1, 0), now)).toBe(packHlc(now, 0));
    expect(clampFutureStamp(packHlc(nextYear, 5), now)).toBe(packHlc(now, 0));
  });

  it('recv never adopts a clock set to next year', () => {
    const clock = createHlc(() => now);
    clock.recv(packHlc(nextYear, 0));
    expect(unpackHlc(clock.tick()).wallMs).toBe(now);
  });

  it('a clamped frame loses to the next honest edit', () => {
    const v = new EntityVersionMap();
    v.accept('habit:1', clampFutureStamp(packHlc(nextYear, 0), now), 'bad');
    expect(v.accept('habit:1', packHlc(now + 1, 0), 'good')).toBe(true);
  });
});

describe('LWW conflict resolution', () => {
  it('higher HLC wins, lower loses', () => {
    expect(hlcWins(100, 'a', 101, 'a')).toBe(true);
    expect(hlcWins(101, 'a', 100, 'z')).toBe(false);
  });

  it('equal HLC tie-breaks by clientId (incoming wins only if its id is greater)', () => {
    expect(hlcWins(100, 'a', 100, 'b')).toBe(true);
    expect(hlcWins(100, 'b', 100, 'a')).toBe(false);
    expect(hlcWins(100, 'a', 100, 'a')).toBe(false);
  });

  it('agrees with the server-side lamportWins on every case', () => {
    for (const [ls, lc, is, ic] of [
      [1, 'a', 2, 'a'], [2, 'a', 1, 'z'], [3, 'a', 3, 'b'], [3, 'b', 3, 'a'], [3, 'a', 3, 'a'],
    ] as const) {
      expect(hlcWins(ls, lc, is, ic)).toBe(lamportWins(ls, lc, is, ic));
    }
  });

  it('EntityVersionMap rejects stale/duplicate frames and tombstones block resurrection', () => {
    const v = new EntityVersionMap();
    expect(v.accept('habit:1', 10, 'a')).toBe(true);
    expect(v.accept('habit:1', 9, 'b')).toBe(false);
    expect(v.accept('habit:1', 10, 'a')).toBe(false); // exact replay
    expect(v.accept('habit:1', 10, 'b')).toBe(true); // tie-break winner
    expect(v.accept('habit:1', 20, 'a')).toBe(true); // tombstone version
    expect(v.isStale('habit:1', 15, 'a')).toBe(true); // stale upsert cannot resurrect
    expect(v.accept('habit:2', 1, 'a')).toBe(true); // independent entity
  });
});

describe('opId + dedupe ring', () => {
  it('createOpId is unique per call and embeds the HLC', () => {
    const ids = new Set(Array.from({ length: 50 }, () => createOpId('client-abcdef', 12345)));
    expect(ids.size).toBeGreaterThan(1);
    expect([...ids][0]).toContain((12345).toString(36));
  });

  it('flags repeats and ignores empty ids', () => {
    const ring = new OpIdRing();
    expect(ring.check('a')).toBe(false);
    expect(ring.check('a')).toBe(true);
    expect(ring.check('')).toBe(false);
    expect(ring.check('')).toBe(false);
  });

  it('keeps exactly the last 500 and evicts the oldest', () => {
    const ring = new OpIdRing(500);
    for (let i = 0; i < 500; i++) ring.check(`op${i}`);
    expect(ring.size).toBe(500);
    expect(ring.has('op0')).toBe(true);
    ring.check('op500'); // evicts op0
    expect(ring.size).toBe(500);
    expect(ring.has('op0')).toBe(false);
    expect(ring.has('op1')).toBe(true);
    expect(ring.check('op0')).toBe(false); // forgotten → treated as new
  });
});
