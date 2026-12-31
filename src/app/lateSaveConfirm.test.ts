// @vitest-environment happy-dom
/** Audit P2-1: a save that lands after its callers gave up must still settle the pending edit. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ save: vi.fn<(uid: string, data: object) => Promise<boolean>>() }));
vi.mock('../services/cloudState/saveCloudUserSettings', async (original) =>
  ({ ...await original<object>(), saveCloudUserSettings: h.save }));

import { AccountHydration } from './accountHydration';
import { persistCloudSettingsPatch } from './persistCloudSettingsPatch';
import { load, noteKnownSettings, overlaySettingsOutbox, recordSettingsEdit } from './settingsOutbox';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  h.save.mockReset();
});
afterEach(() => vi.useRealTimers());

async function giveUpThenReconnect(uid: string, during?: (refs: Refs) => void) {
  const refs = makeRefs(uid);
  noteKnownSettings(uid, { surfaceTheme: 'sun' });
  recordSettingsEdit(uid, { surfaceTheme: 'amoled' });
  h.save.mockResolvedValue(false);
  const done = persistCloudSettingsPatch(refs, refs.account.current, { surfaceTheme: 'amoled' }, false, Date.now());
  await vi.advanceTimersByTimeAsync(300_000);
  await done; // the caller has now been told it failed
  expect(load(uid).edits.surfaceTheme?.value).toBeDefined();
  during?.(refs);
  h.save.mockResolvedValue(true);
  window.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(1_000);
  return refs;
}

function makeRefs(uid: string) {
  return {
    account: { current: new AccountHydration(uid) },
    recentCloudWriteTimestampsRef: { current: [] as number[] },
    pendingBurstPatchRef: { current: null },
    pendingBurstFlushTimerRef: { current: null as number | null },
    lastServerFieldsRef: { current: {} as Record<string, string> },
    setFirestoreSynced: vi.fn(),
  };
}
type Refs = ReturnType<typeof makeRefs>;

it('settles the edit, so an older remote value can win again', async () => {
  const refs = await giveUpThenReconnect('late-1');
  expect(load('late-1').edits.surfaceTheme?.value).toBeUndefined();
  expect(refs.setFirestoreSynced).toHaveBeenCalledWith(true);
  const back = { surfaceTheme: 'sun', updatedAtMs: Date.now() + 1_000 };
  expect(overlaySettingsOutbox('late-1', back).data.surfaceTheme).toBe('sun');
});

it('leaves a cleared outbox alone once that account signed out', async () => {
  const refs = await giveUpThenReconnect('late-2', (r) => {
    r.account.current = null as never;
    localStorage.clear();
  });
  expect(localStorage.length).toBe(0);
  expect(refs.setFirestoreSynced).not.toHaveBeenCalled();
});
