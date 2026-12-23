import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAiAccount, isAiAccount, releaseAiAccount, switchAiAccount } from './accountScope';
import { getCloudMemories, saveAiMemory } from '../memoryStore';
import { getAliases, saveAlias } from './aliasStore';
import { getStyleExamples, getStyleTone, saveStyleExample, setStyleTone } from './styleStore';
import { getRollingContext, recordConfirmedTurn } from './rollingContext';
import { startAccountMemorySync } from './sync';
import { getProviderMode, setProviderMode } from '../providerMode';

const fake = vi.hoisted(() => ({
  listen: new Map<string, Array<{ next: (snap: unknown) => void; active: boolean }>>(),
  writes: new Map<string, Record<string, unknown>>(),
  deletedDb: vi.fn(),
  send: vi.fn(),
}));

vi.mock('../../firebase/core', () => ({ db: {} }));
vi.mock('../../firebase/memoriesRepo', () => ({ sanitizeMemoryItem: (item: unknown) => item }));
vi.mock('../native/aiBridge', () => ({ aiSend: fake.send }));
vi.mock('firebase/firestore', () => ({
  collection: (base: string, ...parts: string[]) => [base, ...parts].join('/'),
  doc: (base: string | object, ...parts: string[]) => [...(typeof base === 'string' ? [base] : []), ...parts].join('/'),
  onSnapshot: (path: string, ...args: Array<unknown>) => {
    const next = (typeof args[0] === 'function' ? args[0] : args[1]) as (snap: unknown) => void;
    const listener = { next, active: true };
    fake.listen.set(path, [...(fake.listen.get(path) ?? []), listener]);
    return () => { listener.active = false; };
  },
  setDoc: async (path: string, value: Record<string, unknown>) => { fake.writes.set(path, value); },
  deleteDoc: async (path: string) => { fake.writes.delete(path); },
  serverTimestamp: () => 123,
}));

function deliver(path: string, docs: Record<string, Record<string, unknown>>, fromCache = false): void {
  const snap = {
    docs: Object.entries(docs).map(([id, value]) => ({ id, data: () => value })),
    data: () => docs['value'],
    metadata: { fromCache },
  };
  for (const { next, active } of fake.listen.get(path) ?? []) if (active) next(snap);
}

function row(path: string): Record<string, Record<string, unknown>> {
  return Object.fromEntries([...fake.writes].filter(([key]) => key.startsWith(path + '/'))
    .map(([key, value]) => [key.slice(path.length + 1), value]));
}

const command = { tool: 'confirmed_proposal', args: { taskActions: [{ operation: 'create', title: 'قراءة' }] } };
const legacy = [{ id: 'old', ruleText: 'قهوة من غير سكر', category: 'general' as const, source: 'user' as const }];

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  vi.stubGlobal('indexedDB', { deleteDatabase: fake.deletedDb });
  fake.listen.clear();
  fake.writes.clear();
  fake.send.mockClear();
  fake.deletedDb.mockClear();
});

afterEach(() => {
  releaseAiAccount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('app boot AI memory scope', () => {
  it('clears A before subscribing B, ignores late results and restores A from its own cloud path', async () => {
    switchAiAccount('gmail-a', startAccountMemorySync);
    const a = getAiAccount();
    saveAiMemory({ id: 'a-note', kind: 'fact', source: 'user', text: 'Private A' });
    expect(await saveAlias('ورق الشغل', command)).toBe(true);
    expect(await saveStyleExample('قصدي قراءة', command, 'correction')).toBe(true);
    setStyleTone('masri_short');
    setProviderMode('local');
    recordConfirmedTurn(a, 'turn-a', 'Private turn', 'Confirmed', 'phone');
    deliver('users/gmail-a/user_aliases', row('users/gmail-a/user_aliases'));
    deliver('users/gmail-a/style_examples', row('users/gmail-a/style_examples'));
    deliver('users/gmail-a/ai_state/style_profile', { value: fake.writes.get('users/gmail-a/ai_state/style_profile')! });
    expect(getAliases()).toHaveLength(1);
    expect(getStyleExamples()).toHaveLength(1);
    expect(getStyleTone()).toBe('masri_short');

    const lateCallback = fake.listen.get('users/gmail-a/ai_memory')![0].next;
    const inFlight = saveAlias('اختصار قديم', command);
    switchAiAccount('gmail-b', startAccountMemorySync);
    lateCallback({ docs: [{ id: 'late', data: () => ({ text: 'Late A' }) }], metadata: { fromCache: false } });
    expect(await inFlight).toBe(false);
    expect(isAiAccount(a)).toBe(false);
    expect(a.signal.aborted).toBe(true);
    expect(getCloudMemories()).toEqual([]);
    expect(getAliases()).toEqual([]);
    expect(getStyleExamples()).toEqual([]);
    expect(getStyleTone()).toBeUndefined();
    expect(getRollingContext()).toBeUndefined();
    expect(getProviderMode()).toBe('cloud');
    expect(localStorage.getItem('dr_ai_ctx_gmail-a')).toBeNull();
    expect(localStorage.getItem('dr_ai_mode_gmail-a')).toBeNull();
    expect(fake.deletedDb).toHaveBeenCalledWith('dr_ai_vec_gmail-a');
    expect(fake.send).toHaveBeenLastCalledWith('account.set', { uid: 'gmail-b' });

    switchAiAccount('gmail-a', startAccountMemorySync);
    deliver('users/gmail-a/ai_memory', row('users/gmail-a/ai_memory'));
    expect(getCloudMemories().map(({ id }) => id)).toEqual(['a-note']);
    switchAiAccount('', startAccountMemorySync);
    expect(fake.send).toHaveBeenLastCalledWith('account.set', { uid: '' });
    expect(saveAiMemory({ kind: 'fact', source: 'user', text: 'No owner' })).toBeNull();
  });

  it('waits for authoritative memory sync before migrating legacy rules', () => {
    switchAiAccount('gmail-a', (account) => startAccountMemorySync(account, legacy));
    deliver('users/gmail-a/ai_memory', {}, true);
    expect(fake.writes.size).toBe(0);
    deliver('users/gmail-a/ai_memory', { legacy_old: { text: legacy[0].ruleText, createdAt: 123 } });
    expect(fake.writes.size).toBe(0);
    expect(getCloudMemories()[0].createdAt).toBe(123);
  });

  it('shares six bounded turns between two simulated devices on the same UID', () => {
    const phoneTime = 1_000;
    vi.setSystemTime(phoneTime);
    switchAiAccount('gmail-a', startAccountMemorySync);
    for (let i = 0; i < 7; i++) recordConfirmedTurn(getAiAccount(), `phone-${i}`, 'س'.repeat(300) + i, 'تم', 'phone');
    const path = 'users/gmail-a/ai_state/rolling_context';
    releaseAiAccount();
    localStorage.removeItem('dr_ai_ctx_gmail-a');
    switchAiAccount('gmail-a', startAccountMemorySync);
    deliver(path, { value: fake.writes.get(path)! });
    const remote = getRollingContext()!;
    expect(remote.originClientId).toBe('phone');
    expect(remote.turns.map(({ id }) => id)).not.toContain('phone-0');
    expect(remote.turns).toHaveLength(6);
    expect(remote.summary.length).toBeLessThanOrEqual(1200);
    vi.setSystemTime(phoneTime + 1);
    recordConfirmedTurn(getAiAccount(), 'pc-1', 'تعديل', 'تم', 'pc');
    expect(fake.writes.get(path)?.originClientId).toBe('pc');
    expect(getRollingContext()?.turns.at(-1)?.id).toBe('pc-1');
  });
});
