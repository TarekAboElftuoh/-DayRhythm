/** Deletes must survive a save that merges with the cloud's own list (rebaseOnCloud). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MemoryItem } from '../types/dayrhythm';
import { confirmSettingsWrite, noteKnownSettings, recordSettingsEdit } from './settingsOutbox';
import { rebaseOnCloud } from './settingsRebase';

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

const profile = (adhanLeadMinutes: number, cupSizeMl: number) => ({ lifeProfile: { adhanLeadMinutes, cupSizeMl } }) as never;
const change = (at: number, adhan: number, cup: number) => {
  recordSettingsEdit('u1', profile(adhan, cup), at);
  noteKnownSettings('u1', profile(adhan, cup));
};

it('a setting changed back after its first save reached the cloud is written back', () => {
  noteKnownSettings('u1', profile(10, 250));
  change(100, 20, 250);
  change(200, 10, 250);
  confirmSettingsWrite('u1', profile(20, 250));
  const cloudNow = { ...(profile(20, 250) as object), updatedAtMs: 100 };
  expect(rebaseOnCloud('u1', profile(10, 250), cloudNow)).toMatchObject({ lifeProfile: { adhanLeadMinutes: 10 } });
});

it('sends only the changed setting, stamped newer than the cloud, or nothing when nothing changed', () => {
  noteKnownSettings('u1', profile(10, 250));
  const cloudNow = { ...(profile(10, 400) as object), updatedAtMs: 500 };
  expect(rebaseOnCloud('u1', profile(10, 250), cloudNow)).not.toHaveProperty('lifeProfile');
  change(100, 20, 250);
  expect(rebaseOnCloud('u1', profile(20, 250), cloudNow)).toEqual({
    lifeProfile: { adhanLeadMinutes: 20 }, fieldUpdatedAtMs: { lifeProfile: 501 },
  });
});

it('an old confirmation does not turn another device\'s setting into an edit of this one', () => {
  noteKnownSettings('u1', profile(10, 250));
  change(100, 20, 250);
  noteKnownSettings('u1', profile(20, 400));
  confirmSettingsWrite('u1', profile(20, 250));
  change(200, 30, 400);
  const cloudNow = { ...(profile(20, 500) as object), updatedAtMs: 150 };
  expect(rebaseOnCloud('u1', profile(30, 400), cloudNow)).toMatchObject({ lifeProfile: { adhanLeadMinutes: 30 } });
  expect(rebaseOnCloud('u1', profile(30, 400), cloudNow)).not.toHaveProperty('lifeProfile.cupSizeMl');
});

it('a tick undone after its save reached the cloud is undone there, with only its own date', () => {
  const day = '2026-12-25';
  const ticked = (read: boolean) => ({
    completedOverrides: { [`${day}:read`]: read, [`${day}:walk`]: true },
    completedOverrideDates: { [`${day}:read`]: day, [`${day}:walk`]: day },
  });
  noteKnownSettings('u1', ticked(false));
  for (const [at, read] of [[100, true], [200, false]] as const) {
    recordSettingsEdit('u1', ticked(read), at);
    noteKnownSettings('u1', ticked(read));
  }
  confirmSettingsWrite('u1', ticked(true));
  const cloudNow = { completedOverrides: { [`${day}:read`]: true, [`${day}:walk`]: false }, updatedAtMs: 100 };
  expect(rebaseOnCloud('u1', ticked(false), cloudNow)).toEqual({
    completedOverrides: { [`${day}:read`]: false }, completedOverrideDates: { [`${day}:read`]: day },
    fieldUpdatedAtMs: { completedOverrides: 101 },
  });
});
