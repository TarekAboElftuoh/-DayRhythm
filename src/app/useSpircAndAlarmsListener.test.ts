import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type FakeUser = { uid: string; getIdToken: (force?: boolean) => Promise<string> };
const m = vi.hoisted(() => ({
  auth: { currentUser: null as FakeUser | null },
  url: 'https://dayrhythm-spirc-broker.tarek13us.workers.dev',
}));
vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useEffect: (run: () => void) => run(),
  useSyncExternalStore: (_s: unknown, get: () => unknown) => get(),
}));
vi.mock('../firebase/core', () => ({ auth: m.auth }));
vi.mock('../services/api/transport', () => ({
  DEFAULT_SPIRC_BROKER_URL: 'https://dayrhythm-spirc-broker.tarek13us.workers.dev',
  getSavedCloudApiUrl: () => m.url,
  subscribeBrokerUrl: () => () => undefined,
}));
vi.mock('../services/cloudState/alarms', () => ({
  cleanupExpiredActiveAlarms: async () => undefined,
  subscribeToActiveAlarms: () => () => undefined,
}));
vi.mock('../engines/audioEngine', () => ({}));
vi.mock('../utils/deviceHelpers', () => ({}));
vi.mock('../firebase/fieldSanitizers', () => ({}));
vi.mock('./nativeCard', () => ({}));
vi.mock('./alarmOccurrenceGuard', () => ({}));
vi.mock('./remoteAlertSignals', () => ({}));
vi.mock('./alertMatch', () => ({}));
vi.mock('./settingsOutbox', () => ({ noteKnownSettings: () => undefined }));

import { AccountHydration } from './accountHydration';
import { useSpircAndAlarmsListener, type UseSpircAndAlarmsListenerParams } from './useSpircAndAlarmsListener';
import { decodeSpircFrame, encodeSpircFrame, SPIRC_ACTION, textEncoder } from '../services/spirc/codec';

class Ws {
  static OPEN = 1;
  static CONNECTING = 0;
  static all: Ws[] = [];
  readyState = 0;
  sent: ArrayBuffer[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (ev: { data: ArrayBuffer }) => void;
  constructor(readonly url: string, readonly protocols?: string[]) { Ws.all.push(this); }
  send(data: ArrayBuffer) { this.sent.push(data); }
  open() { this.readyState = 1; this.onopen?.(); }
  close() { this.readyState = 3; this.onclose?.(); }
  row(serverSeq: number) {
    const bytes = encodeSpircFrame({
      version: 1, action: SPIRC_ACTION.UPSERT, entityKind: 6, entityId: `habit:${serverSeq}`, clientId: 'peer',
      opId: 'catchup', lamportSeq: 1000 + serverSeq, timestampMs: 1, deleted: false, payload: textEncoder.encode('{}'), serverSeq,
    });
    this.onmessage?.({ data: bytes.slice().buffer as ArrayBuffer });
  }
}

const KEY = 'dayrhythm_spirc_last_server_seq_v2_dayrhythm-spirc-broker.tarek13us.workers.dev_u1';
const mem = new Map<string, string>();
const flush = () => vi.advanceTimersByTimeAsync(0);
const since = (ws: Ws) => decodeSpircFrame(new Uint8Array(ws.sent[0])).serverSeq ?? 0;
const cluster = { current: null as { close: () => void } | null };

function mount(session = new AccountHydration('u1')) {
  const apply = vi.fn(() => true);
  const ref = <T,>(current: T) => ({ current });
  useSpircAndAlarmsListener({
    firebaseUser: { uid: 'u1' }, account: ref(session), clientIdRef: ref('me'), spircClusterRef: cluster,
    handledDismissedAlarmIdsRef: ref(new Set()), seenSyncOpIdsRef: ref(new Set()), persistentAlertRef: ref(null),
    applyEntityDeltaRef: ref(apply), applyOrDeferRef: ref(() => undefined),
  } as unknown as UseSpircAndAlarmsListenerParams);
  return { apply, session };
}

beforeEach(() => {
  vi.useFakeTimers();
  Ws.all = [];
  mem.clear();
  m.url = 'https://dayrhythm-spirc-broker.tarek13us.workers.dev';
  let n = 0;
  m.auth.currentUser = { uid: 'u1', getIdToken: vi.fn(async () => `tok${++n}`) };
  vi.stubGlobal('WebSocket', Ws);
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout, setInterval, clearInterval }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
});
afterEach(() => { cluster.current?.close(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('connects with the Firebase token and takes a fresh one on every reconnect', async () => {
  mount();
  await flush();
  expect(Ws.all[0].protocols).toEqual(['dayrhythm-spirc', 'bearer.tok1']);
  expect(Ws.all[0].url).not.toContain('tok1');
  Ws.all[0].open();
  Ws.all[0].close();
  await vi.advanceTimersByTimeAsync(1_500);
  expect(Ws.all[1].protocols).toEqual(['dayrhythm-spirc', 'bearer.tok2']);
  expect(m.auth.currentUser!.getIdToken).toHaveBeenLastCalledWith(false);
});

it('forces one new token after a refused handshake, not one per retry', async () => {
  mount();
  await flush();
  for (let i = 0; i < 4; i++) {
    Ws.all[Ws.all.length - 1].close();
    await vi.advanceTimersByTimeAsync(10_000);
  }
  const forced = vi.mocked(m.auth.currentUser!.getIdToken).mock.calls.filter(([force]) => force);
  expect(forced).toHaveLength(1);
});

it('sends no token, and opens no socket, for another account or another server', async () => {
  m.auth.currentUser!.uid = 'someone-else';
  mount();
  await flush();
  expect(Ws.all).toHaveLength(0);
  cluster.current?.close();
  m.auth.currentUser!.uid = 'u1';
  m.url = 'https://evil.example';
  mount();
  await flush();
  expect(Ws.all).toHaveLength(0);
});

it('opens a single socket when a resume overtakes a pending token', async () => {
  mount();
  window.dispatchEvent(new Event('online'));
  await flush();
  expect(Ws.all).toHaveLength(1);
});

it('resumes from the saved cursor instead of from zero', async () => {
  mem.set(KEY, '42');
  mount();
  await flush();
  Ws.all[0].open();
  expect(since(Ws.all[0])).toBe(42);
});

it('saves the cursor only once the account baseline has let the rows through', async () => {
  const { apply, session } = mount();
  await flush();
  Ws.all[0].open();
  expect(since(Ws.all[0])).toBe(0);
  Ws.all[0].row(5);
  expect(apply).not.toHaveBeenCalled();
  expect(mem.has(KEY)).toBe(false);
  session.applyBaseline({}, () => undefined);
  expect(apply).toHaveBeenCalledOnce();
  Ws.all[0].row(6);
  expect(mem.get(KEY)).toBe('6');
});

it('applies rows from the native socket without moving the cursor past rows we still miss', async () => {
  const { apply, session } = mount();
  session.applyBaseline({}, () => undefined);
  await flush();
  const source = new Ws('x');
  let bytes = new ArrayBuffer(0);
  source.onmessage = (ev) => { bytes = ev.data; };
  source.row(90);
  window.dispatchEvent(new CustomEvent('dayrhythm:spirc-frame', { detail: {
    uid: 'u1', socketUrl: Ws.all[0].url, bytes: btoa(String.fromCharCode(...new Uint8Array(bytes))),
  } }));
  expect(apply).toHaveBeenCalledOnce();
  expect(mem.has(KEY)).toBe(false);
});
