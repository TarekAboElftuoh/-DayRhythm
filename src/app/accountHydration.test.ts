import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountHydration, transitionAccount, type AccountHydrationRef } from './accountHydration';
import { getSavedCloudApiUrl, subscribeBrokerUrl } from '../services/api/transport';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('account hydration', () => {
  it.each([true, false])('reconciles the baseline and live updates (live first: %s)', (liveFirst) => {
    const session = new AccountHydration('account');
    const state: Record<string, unknown> = {};
    const apply = (fields: Record<string, unknown>) => { Object.assign(state, fields); };
    const live = () => session.legacy({
      updatedAtMs: 30, quietMode: 'silent_all', habits: [],
      lifeProfile: { cupSizeMl: 250 }, changedSettingKeys: ['quietMode'],
    }, 'pc', apply);
    if (liveFirst) live();
    session.applyBaseline({ habits: [{ id: 'habit-1' }], lifeProfile: { cupSizeMl: 300 }, updatedAtMs: 20 }, apply);
    if (!liveFirst) live();
    expect(state).toMatchObject({
      habits: [{ id: 'habit-1' }], lifeProfile: { cupSizeMl: 300 }, quietMode: 'silent_all',
    });
  });

  it('keeps restored lists when an old PC aggregate contains an explicit empty list', () => {
    const session = new AccountHydration('account');
    const apply = vi.fn();
    session.legacy({ habits: [], updatedAtMs: 40 }, 'old-pc', apply);
    session.applyBaseline({ habits: [{ id: 'habit-1' }], updatedAtMs: 10 }, apply);
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('does not block Firestore or Drive after a no-op water catch-up', () => {
    const session = new AccountHydration('account');
    const apply = vi.fn();
    session.entity('water:old-date', 10_000, () => true);
    session.firestore({ lifeProfile: { cupSizeMl: 350 }, updatedAtMs: 20 }, apply);
    session.drive({ chatMessages: ['backup-only'], lifeProfile: { cupSizeMl: 250 } }, apply);
    session.applyBaseline({ lifeProfile: { cupSizeMl: 300 }, updatedAtMs: 10 }, apply);
    expect(apply).toHaveBeenCalledTimes(3);
    expect(apply.mock.calls[1][0]).toMatchObject({ lifeProfile: { cupSizeMl: 350 } });
    expect(apply).toHaveBeenLastCalledWith({ chatMessages: ['backup-only'] });
  });

  it('opens a new session for null → UID and cancels A work on A → B', () => {
    vi.useFakeTimers();
    const ref: AccountHydrationRef = { current: null };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reset = vi.fn(() => clearTimeout(timer));
    const write = vi.fn();
    transitionAccount(ref, 'A', reset);
    const a = ref.current;
    expect(a?.ready).toBe(false);
    timer = setTimeout(() => { if (ref.current === a) write(); }, 10);
    transitionAccount(ref, 'B', reset);
    transitionAccount(ref, 'B', reset);
    vi.advanceTimersByTime(10);
    expect(ref.current?.uid).toBe('B');
    expect(reset).toHaveBeenCalledTimes(2);
    expect(write).not.toHaveBeenCalled();
  });

  it('retries failed baseline application and applies buffered updates once', () => {
    const session = new AccountHydration('account');
    const apply = vi.fn().mockImplementationOnce(() => { throw new Error('apply failed'); });
    const delta = vi.fn(() => true);
    session.entity('habit:one', 20, delta);
    expect(() => session.applyBaseline({ habits: [] }, apply)).toThrow('apply failed');
    expect(session.ready).toBe(false);
    session.applyBaseline({ habits: [] }, apply);
    session.applyBaseline({ habits: [] }, apply);
    expect(session.ready).toBe(true);
    expect(apply).toHaveBeenCalledTimes(2);
    expect(delta).toHaveBeenCalledOnce();
  });

  it('notifies the socket URL subscriber when Firestore restores a custom broker', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key), setItem: storage.set.bind(storage) });
    vi.stubGlobal('window', new EventTarget());
    const connect = vi.fn();
    const session = new AccountHydration('account');
    const apply = vi.fn();
    const initialUrl = getSavedCloudApiUrl();
    session.legacy({ memories: [{ id: 'old-broker' }] }, 'pc', apply, () => getSavedCloudApiUrl() === initialUrl);
    let url = getSavedCloudApiUrl();
    connect(url);
    const unsubscribe = subscribeBrokerUrl(() => {
      const next = getSavedCloudApiUrl();
      if (next !== url) connect(url = next);
    });
    localStorage.setItem('dayrhythm_cloud_api_url', 'https://custom.tarek13us.workers.dev/');
    window.dispatchEvent(new Event('dayrhythm:broker-url'));
    expect(connect).toHaveBeenCalledTimes(2);
    expect(connect).toHaveBeenLastCalledWith('https://custom.tarek13us.workers.dev');
    session.applyBaseline({}, apply);
    expect(apply).not.toHaveBeenCalled();
    unsubscribe();
  });
});
