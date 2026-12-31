import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hydrateDriveBackup, type HydrateDriveCtx } from '../../../app/hydrateDriveBackup';
import * as drive from '../../googleDriveStorage';

vi.mock('../../googleDriveStorage', () => ({
  loadFromGoogleDriveAppData: vi.fn(),
  cancelPendingDriveUploads: vi.fn(),
}));

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

/** A context whose setters keep a real value, so the test reads what the app would show. */
function setup() {
  const state: Record<string, unknown> = {
    Medications: [{ id: 'm1', name: 'Real', time24: '08:00', times24: ['08:00'] }],
    Habits: [{ id: 'h1', title: 'Read' }],
    Memories: [{ id: 'mem1', ruleText: 'keep', category: 'general' }],
    CreativeActivities: [{ id: 'c1', name: 'Draw' }],
    ChatMessages: [],
    HydrationHistory: Array.from({ length: 7 }, (_, i) => ({ dateKey: `2026-12-2${i}`, cupsLogged: 0, targetCups: 8, slots: [] })),
  };
  const ref = <T,>(current: T) => ({ current });
  const ctx = new Proxy({
    LAST_FIRESTORE_UPDATED_AT_KEY: 'last', TRAVEL_STATE_STORAGE_KEY: 'travel',
    hasHydratedGoogleDriveRef: ref(false), lastFirestoreUpdatedAtRef: ref(0), localWriteLockUntilRef: ref(0),
    lifeProfileRef: ref({}), medicationsRef: ref(state.Medications), quietModeRef: ref('normal'),
    sanctuaryOverrideUntilMsRef: ref(0), lastScheduledAlarmsJsonRef: ref(''), travelStateRef: ref({ updatedAt: 0 }),
    showToast: () => {},
  } as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target || !key.startsWith('set')) return target[key];
      const name = key.slice(3);
      return (next: unknown) => { state[name] = typeof next === 'function' ? (next as (p: unknown) => unknown)(state[name]) : next; };
    },
  }) as unknown as HydrateDriveCtx;
  return { ctx, state };
}

const restore = async (data: unknown) => {
  vi.mocked(drive.loadFromGoogleDriveAppData).mockResolvedValue({ status: 'ok', data: data as never });
  const s = setup();
  const status = await hydrateDriveBackup('token', s.ctx);
  return { ...s, status };
};
const ids = (list: unknown) => (list as Array<{ id: string }>).map((x) => x.id);

describe('corrupted and partial Drive backups', () => {
  it.each([[null], [42], ['x'], [{}], [{ name: 'no id' }]])('a list of unreadable rows (%j) replaces nothing', async (row) => {
    const { state, status } = await restore({ medications: [row], habits: [row], memories: [row], creativeActivities: [row] });
    expect(status).toBe('restored');
    expect(ids(state.Medications)).toEqual(['m1']);
    expect(ids(state.Habits)).toEqual(['h1']);
    expect(ids(state.Memories)).toEqual(['mem1']);
    expect(ids(state.CreativeActivities)).toEqual(['c1']);
  });

  it('keeps the readable rows of a half-broken list and invents no items', async () => {
    const { state } = await restore({
      medications: [null, { id: 'm2', name: 'Good', time24: '09:00' }],
      habits: [null, { id: 'h2', title: 'Walk' }],
      memories: [7, { id: 'mem2', ruleText: 'r' }],
      creativeActivities: [null, { id: 'c2', name: 'Sing' }],
    });
    expect(ids(state.Medications)).toEqual(['m2']);
    expect(ids(state.Habits)).toEqual(['h2']);
    expect(ids(state.Memories)).toEqual(['mem2']);
    expect(ids(state.CreativeActivities)).toEqual(['c2']);
  });

  it.each([
    {}, { medications: 'nope', habits: 5, memories: {}, hydrationHistory: [null] },
    { hydrationHistory: Array.from({ length: 7 }, () => null) },
    { chatMessages: [null, 3], travelState: 'x', lifeProfile: 9, quietMode: {} },
  ])('a partial or wrongly typed backup never throws: %j', async (data) => {
    const { status, state } = await restore(data);
    expect(status).toBe('restored');
    expect(ids(state.Medications)).toEqual(['m1']);
    expect((state.ChatMessages as unknown[]).every(Boolean)).toBe(true);
  });

  it('a genuinely empty list from a newer backup still applies', async () => {
    const { state } = await restore({ habits: [], medications: [], updatedAtMs: 5, medicationsUpdatedAt: 5 });
    expect(state.Habits).toEqual([]);
    expect(state.Medications).toEqual([]);
  });
});

describe('water history in a Drive backup', () => {
  const logged = (dateKey: string) => ({ dateKey, labelAr: 'd', cupsLogged: 3, targetCups: 8, slots: [true, true, true, false] });

  it('an old backup without date keys still merges its cups', async () => {
    const { state } = await restore({ hydrationHistory: Array.from({ length: 7 }, () => logged('')) });
    expect((state.HydrationHistory as Array<{ cupsLogged: number }>).at(-1)?.cupsLogged).toBe(3);
  });
});
