/** Audit P1-2: after a restart, an older remote row must not replace a newer un-ACKed local edit. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connectSpircCluster } from './cluster';
import { SPIRC_ACTION, SPIRC_ENTITY_KIND_BY_NAME, encodeSpircFrame, textEncoder } from './codec';
import { packHlc } from './hlc';

class MockWs {
  static OPEN = 1;
  static instances: MockWs[] = [];
  readyState = 0;
  binaryType = '';
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: ArrayBuffer }) => void) | null = null;
  onerror: unknown = null;
  constructor(public url: string) { MockWs.instances.push(this); }
  send() {}
  close() {}
}

const store = new Map<string, string>();
beforeEach(() => {
  vi.useFakeTimers({ now: 2_000_000_000_000 });
  MockWs.instances = [];
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal('WebSocket', MockWs);
  vi.stubGlobal('window', { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const connect = async (onRemote: () => void) => {
  const handle = connectSpircCluster('https://broker.test', 'u', 'phone', onRemote);
  await vi.advanceTimersByTimeAsync(10);
  return handle;
};

it('ignores a catch-up row older than the pending edit, and takes a newer one', async () => {
  (await connect(() => {})).sendEntity('memory', 'm1', { ruleText: 'offline edit' });
  const onRemote = vi.fn();
  await connect(onRemote);
  const socket = MockWs.instances[MockWs.instances.length - 1];
  const row = (wallMs: number) => {
    const bytes = encodeSpircFrame({
      version: 2, action: SPIRC_ACTION.UPSERT, entityKind: SPIRC_ENTITY_KIND_BY_NAME.memory, entityId: 'memory:m1',
      clientId: 'pc', opId: 'catchup', lamportSeq: packHlc(wallMs, 0), timestampMs: wallMs, deleted: false,
      payload: textEncoder.encode('{"ruleText":"other"}'),
    });
    socket.onmessage?.({ data: bytes.slice().buffer as ArrayBuffer });
  };
  row(Date.now() - 60_000);
  expect(onRemote).not.toHaveBeenCalled();
  row(Date.now() + 1_000);
  expect(onRemote).toHaveBeenCalledTimes(1);
});
