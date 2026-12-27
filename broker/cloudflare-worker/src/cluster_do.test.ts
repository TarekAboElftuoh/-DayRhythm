import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { ClusterDO } from './cluster_do';
import { decodeSpircFrame, encodeSpircFrame, SPIRC_ACK, SPIRC_CATCHUP, SPIRC_NACK, SpircFrame } from './spirc_wire';

class FakeWs {
  sent: Array<string | Uint8Array> = [];
  send(m: string | Uint8Array) {
    this.sent.push(m);
  }
  frames(): SpircFrame[] {
    return this.sent.filter((m): m is Uint8Array => typeof m !== 'string').map((m) => decodeSpircFrame(m));
  }
}

function makeDo() {
  const db = new DatabaseSync(':memory:');
  const sockets: FakeWs[] = [];
  const ctx = {
    storage: {
      sql: {
        exec: (q: string, ...b: unknown[]) => {
          const st = db.prepare(q);
          if (/^\s*(SELECT|PRAGMA)/i.test(q)) return st.all(...(b as never[]));
          st.run(...(b as never[]));
          return [];
        },
      },
    },
    acceptWebSocket: () => {},
    getWebSockets: () => sockets,
  };
  const d = new ClusterDO(ctx as never);
  return { d, db, sockets };
}

const enc = new TextEncoder();
const frame = (over: Partial<SpircFrame>): SpircFrame => ({
  version: 2,
  action: 1,
  entityKind: 1,
  entityId: 'state_v3',
  clientId: 'a',
  opId: 'op1',
  lamportSeq: 10,
  timestampMs: 1000,
  deleted: false,
  payload: enc.encode('{"x":1}'),
  ...over,
});
const send = (d: ClusterDO, ws: FakeWs, f: SpircFrame) =>
  d.webSocketMessage(ws as never, encodeSpircFrame(f).buffer as ArrayBuffer);

describe('ClusterDO v2 protocol', () => {
  it('assigns increasing server_seq, ACKs v2 sender, broadcasts to peers', async () => {
    const { d, sockets } = makeDo();
    const a = new FakeWs();
    const b = new FakeWs();
    sockets.push(a, b);
    await d.fetch(new Request('http://x/'));
    await send(d, a, frame({ opId: 'o1', entityId: 'e1' }));
    await send(d, a, frame({ opId: 'o2', entityId: 'e2' }));
    const acks = a.frames().filter((f) => f.action === SPIRC_ACK);
    expect(acks.map((f) => [f.opId, f.serverSeq])).toEqual([
      ['o1', 1],
      ['o2', 2],
    ]);
    expect(b.frames().map((f) => f.entityId)).toEqual(['e1', 'e2']);
  });

  it('NACKs stale v2 frame with winner; v1 sender gets legacy silent drop', async () => {
    const { d, sockets } = makeDo();
    const a = new FakeWs();
    sockets.push(a);
    await d.fetch(new Request('http://x/'));
    await send(d, a, frame({ lamportSeq: 20, opId: 'win' }));
    a.sent.length = 0;
    await send(d, a, frame({ lamportSeq: 5, opId: 'late', clientId: 'b' }));
    const nack = a.frames()[0];
    expect(nack.action).toBe(SPIRC_NACK);
    expect(nack.opId).toBe('late');
    const winner = decodeSpircFrame(nack.payload);
    expect(winner.lamportSeq).toBe(20);
    expect(winner.clientId).toBe('a');
    a.sent.length = 0;
    await send(d, a, frame({ version: 1, lamportSeq: 4, opId: 'v1late', clientId: 'b' }));
    expect(a.sent).toEqual([]);
  });

  it('CATCHUP returns only rows with server_seq > since; v1 sender gets no ACK', async () => {
    const { d, sockets } = makeDo();
    const a = new FakeWs();
    const c = new FakeWs();
    sockets.push(a, c);
    await d.fetch(new Request('http://x/'));
    for (const id of ['e1', 'e2', 'e3']) await send(d, a, frame({ entityId: id, opId: id }));
    await send(d, a, frame({ version: 1, entityId: 'e4', opId: 'v1' }));
    expect(a.frames().filter((f) => f.opId === 'v1' && f.action === SPIRC_ACK)).toEqual([]);
    await send(d, c, frame({ action: SPIRC_CATCHUP, entityId: '', serverSeq: 2, payload: new Uint8Array(0) }));
    expect(c.frames().filter((f) => f.opId === 'catchup').map((f) => [f.entityId, f.serverSeq])).toEqual([
      ['e3', 3],
      ['e4', 4],
    ]);
  });

  it('live peer broadcast of a stored frame carries server_seq', async () => {
    const { d, sockets } = makeDo();
    const a = new FakeWs();
    const c = new FakeWs();
    sockets.push(a, c);
    await d.fetch(new Request('http://x/'));
    await send(d, a, frame({ entityId: 'e1', opId: 'e1' }));
    await send(d, a, frame({ entityId: 'e2', opId: 'e2' }));
    expect(c.frames().map((f) => [f.entityId, f.serverSeq])).toEqual([
      ['e1', 1],
      ['e2', 2],
    ]);
  });

  it('migrates v1 table: backfills server_seq and keeps FULL_SYNC working', async () => {
    const { d, db, sockets } = makeDo();
    db.exec(`CREATE TABLE spirc_entities (entity_id TEXT PRIMARY KEY, entity_kind INTEGER NOT NULL, lamport_seq INTEGER NOT NULL,
      client_id TEXT NOT NULL, timestamp_ms INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, payload BLOB NOT NULL);
      INSERT INTO spirc_entities VALUES ('old',1,1,'a',1,0,x'7b7d');`);
    const a = new FakeWs();
    sockets.push(a);
    await d.fetch(new Request('http://x/'));
    await send(d, a, frame({ version: 1, action: 5, payload: new Uint8Array(0) }));
    expect(a.frames().map((f) => f.entityId)).toEqual(['old']);
    await send(d, a, frame({ entityId: 'new', opId: 'n' }));
    expect(a.frames().find((f) => f.action === SPIRC_ACK)?.serverSeq).toBe(2);
  });
});
