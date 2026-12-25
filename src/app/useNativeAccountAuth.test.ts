import { beforeEach, expect, it, vi } from 'vitest';
import { startNativeAccountAuth, startWindowsSpircToken } from './useNativeAccountAuth';

type FakeUser = { uid: string; isAnonymous?: boolean; getIdToken: () => Promise<string> };
const fake = vi.hoisted(() => ({
  auth: { currentUser: null as FakeUser | null, onIdTokenChanged: () => () => undefined },
}));
vi.mock('../firebase/core', () => ({
  auth: fake.auth,
  firebaseConfig: { apiKey: 'k', projectId: 'p' },
  getNativeCloudAuthPayload: () => JSON.stringify({ uid: fake.auth.currentUser?.uid }),
}));

const user = (uid: string, isAnonymous = false): FakeUser => ({ uid, isAnonymous, getIdToken: async () => `token-${uid}` });
const calls: string[] = [];
const native = { setCloudAuth: (json: string) => void calls.push(json === '{}' ? 'left' : JSON.parse(json).uid) };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => { calls.length = 0; });

it('reports a direct switch before anything of the next account is pushed', async () => {
  fake.auth.currentUser = user('a');
  const leave = startNativeAccountAuth(native, 'a');
  await settle();
  fake.auth.currentUser = user('b');
  leave();
  calls.push('b alarms and widgets');
  startNativeAccountAuth(native, 'b');
  await settle();
  expect(calls).toEqual(['a', 'left', 'b alarms and widgets', 'b']);
});

it.each([['sign-out', null], ['an anonymous session', user('anon', true)]])('reports %s', async (_name, next) => {
  fake.auth.currentUser = user('a');
  const leave = startNativeAccountAuth(native, 'a');
  await settle();
  fake.auth.currentUser = next;
  leave();
  expect(calls).toEqual(['a', 'left']);
});

it('an unmount with the same account wipes nothing', async () => {
  fake.auth.currentUser = user('a');
  const leave = startNativeAccountAuth(native, 'a');
  await settle();
  leave();
  expect(calls).toEqual(['a']);
});

it('drops a token that arrives after the account left', async () => {
  fake.auth.currentUser = user('a');
  const leave = startNativeAccountAuth(native, 'a');
  fake.auth.currentUser = null;
  leave();
  await settle();
  expect(calls).toEqual(['left']);
});

it('gives the Windows host each token of its own account only', async () => {
  const sent: string[] = [];
  fake.auth.currentUser = user('a');
  const stop = startWindowsSpircToken((message) => void sent.push(message), 'a');
  await settle();
  expect(sent.map((m) => JSON.parse(m))).toEqual([{ type: 'sync-uid', uid: 'a', idToken: 'token-a' }]);
  startWindowsSpircToken((message) => void sent.push(message), 'b');
  await settle();
  expect(sent).toHaveLength(1);
  stop();
});
