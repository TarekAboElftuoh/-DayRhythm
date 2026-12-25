import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMedicationDoseActions } from '../hooks/medications/doseActions';
import { sanitizeMedicationItem } from '../firebase/medSanitizers';
import type { CreativeActivityItem, MemoryItem } from '../types/dayrhythm';
import { getStorageWriteFailures, persistedSetter, writeStorage } from '../utils/persistedSetter';
import { useCreativeHandlers } from './useCreativeHandlers';
import { useMemoryAndSleepHandlers } from './useMemoryAndSleepHandlers';

const sendEntityDiff = vi.hoisted(() => vi.fn());
vi.mock('../services/spircClient', async (original) => ({ ...await original<object>(), sendEntityDiff }));
vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(),
  useCallback: (fn: unknown) => fn, useRef: (value: unknown) => ({ current: value }),
}));

const mem = new Map<string, string>();
const setItem = vi.fn((k: string, v: string) => { mem.set(k, v); });
beforeEach(() => {
  mem.clear();
  setItem.mockReset().mockImplementation((k, v) => { mem.set(k, v); });
  sendEntityDiff.mockClear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** React-like setter: eager, or deferred and run twice (StrictMode). */
function fakeState<T>(initial: T, deferred: boolean) {
  const state = { value: initial, inUpdater: false };
  const set = (update: T | ((prev: T) => T)) => {
    const run = () => {
      state.inUpdater = true;
      const fn = update as (prev: T) => T;
      const next = typeof update === 'function' ? fn(state.value) : update;
      if (deferred && typeof update === 'function') fn(state.value);
      state.inUpdater = false;
      state.value = next;
    };
    if (deferred) setTimeout(run, 0);
    else run();
  };
  return { state, set };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe.each([['eager', false], ['deferred, double-invoked', true]])('%s updater', (_name, deferred) => {
  it('persists once, outside the updater', async () => {
    const { state, set } = fakeState<string[]>([], deferred);
    const save = vi.fn(() => expect(state.inUpdater).toBe(false));
    persistedSetter(set, save)((prev) => [...prev, 'a']);
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(['a']);
  });

  it('creative and memory handlers sync once', async () => {
    const creative = fakeState<CreativeActivityItem[]>([], deferred);
    const memory = fakeState<MemoryItem[]>([], deferred);
    const push = vi.fn(async () => { expect(creative.state.inUpdater || memory.state.inUpdater).toBe(false); });
    const backup = vi.fn(async () => true);
    const common = { pushToTasksVaultImmediately: push, pushFullCloudBackupImmediately: backup, showToast: vi.fn() };
    useCreativeHandlers({ ...common, activeTimeZone: 'UTC', setCreativeActivities: creative.set,
      handleExecuteCalendarActions: vi.fn(),
    }).handleAddCreativeActivity({ name: 'رسم', weeklyGoalSessions: 2, sessionMinutes: 30 });
    useMemoryAndSleepHandlers({ ...common, setMemories: memory.set, dailyRhythmPlan: {}, lifeProfile: {} } as unknown as Parameters<typeof useMemoryAndSleepHandlers>[0])
      .handleAddMemory({ category: 'general' as MemoryItem['category'], ruleText: 'قاعدة' });
    await settle();
    expect(push).toHaveBeenCalledTimes(2);
    expect(backup).toHaveBeenCalledTimes(2);
    expect(sendEntityDiff).toHaveBeenCalledTimes(1);
  });

  it('returns creative action results once', async () => {
    const creative = fakeState<CreativeActivityItem[]>([], deferred);
    const results = await useCreativeHandlers({
      activeTimeZone: 'UTC', setCreativeActivities: creative.set, handleExecuteCalendarActions: vi.fn(),
      pushToTasksVaultImmediately: vi.fn(async () => {}), pushFullCloudBackupImmediately: vi.fn(async () => true), showToast: vi.fn(),
    }).handleExecuteCreativeActions([{ operation: 'add', name: 'خط' }]);
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe(creative.state.value[0].id);
  });
});

it('medication commit diffs against the old storage before the setter saves', () => {
  const med = sanitizeMedicationItem({ id: 'm', name: 'دواء', times24: ['08:00'] });
  mem.set('meds', JSON.stringify([med]));
  const { set } = fakeState([med], false);
  const seenBefore: string[] = [];
  const persist = vi.fn((next: unknown) => { seenBefore.push(mem.get('meds')!); mem.set('meds', JSON.stringify(next)); });
  useMedicationDoseActions({
    activeTimeZone: 'UTC', medications: [med], persistAndSyncMedications: persist,
    setMedications: persistedSetter(set, (next) => writeStorage('meds', JSON.stringify(next))),
    getEffectiveUid: () => '', clientIdRef: { current: 't' }, onMedicationConfirmedAlertCleanup: vi.fn(),
    triggerHapticWaveform: vi.fn(), showToast: vi.fn(),
  }).handleToggleMedication('m');
  expect(persist).toHaveBeenCalledTimes(1);
  expect(seenBefore[0]).toBe(JSON.stringify([med]));
});

describe('silent storage retry', () => {
  const fail = () => { throw new Error('quota'); };

  it('retries a transient failure', () => {
    vi.useFakeTimers();
    setItem.mockImplementationOnce(fail);
    writeStorage('k', 'v');
    vi.advanceTimersByTime(250);
    expect(mem.get('k')).toBe('v');
    expect(getStorageWriteFailures()).not.toContain('k');
  });

  it('records a persistent failure, and a later write clears it', () => {
    vi.useFakeTimers();
    setItem.mockImplementation(fail);
    writeStorage('q', 'v');
    vi.advanceTimersByTime(10_000);
    expect(setItem).toHaveBeenCalledTimes(4);
    expect(getStorageWriteFailures()).toContain('q');
    setItem.mockImplementation((k, v) => { mem.set(k, v); });
    writeStorage('q', 'w');
    expect(getStorageWriteFailures()).not.toContain('q');
  });

  it('never overwrites a newer value written by someone else', () => {
    vi.useFakeTimers();
    setItem.mockImplementationOnce(fail);
    writeStorage('n', 'old');
    mem.set('n', 'newer');
    vi.advanceTimersByTime(10_000);
    expect(mem.get('n')).toBe('newer');
  });
});
