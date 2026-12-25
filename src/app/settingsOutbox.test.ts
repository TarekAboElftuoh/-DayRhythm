/** Deletes must survive a save that merges with the cloud's own list (rebaseOnCloud). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MemoryItem } from '../types/dayrhythm';
import { confirmSettingsWrite, noteKnownSettings, rebaseOnCloud, recordSettingsEdit } from './settingsOutbox';

const memory = (id: string): MemoryItem => ({ id, category: 'general', ruleText: id, source: 'user' });
const list = (...ids: string[]) => ({ memories: ids.map(memory) });
const cloud = (at: number, ...ids: string[]) => ({ ...list(...ids), updatedAtMs: at });
const sentIds = (batch: { memories?: MemoryItem[] }) => batch.memories?.map((m) => m.id);
/** What a local change does: record the edit, then take the new list as the one on screen. */
const edit = (at: number, ...ids: string[]) => {
  recordSettingsEdit('u1', list(...ids), at);
  noteKnownSettings('u1', list(...ids));
};

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v),
  });
  noteKnownSettings('u1', list('a'));
});
afterEach(() => vi.unstubAllGlobals());

it('removes an item deleted after its save reached the cloud but before the reply', () => {
  edit(100, 'new', 'a');
  edit(200, 'a');
  confirmSettingsWrite('u1', list('new', 'a'));
  expect(sentIds(rebaseOnCloud('u1', list('a'), cloud(100, 'new', 'a')))).toEqual(['a']);
});

it('still sees a delete of another device\'s item after an older save is confirmed', () => {
  edit(100, 'mine', 'a');
  noteKnownSettings('u1', list('mine', 'a', 'pc'));
  confirmSettingsWrite('u1', list('mine', 'a'));
  edit(300, 'mine', 'a');
  expect(sentIds(rebaseOnCloud('u1', list('mine', 'a'), cloud(200, 'mine', 'a', 'pc')))).toEqual(['mine', 'a']);
});

it('sends no list when nothing here is pending, and the whole list when the cloud has none', () => {
  expect(rebaseOnCloud('u1', list('a'), cloud(100, 'a', 'pc'))).not.toHaveProperty('memories');
  expect(sentIds(rebaseOnCloud('u1', list('a'), {}))).toEqual(['a']);
});
