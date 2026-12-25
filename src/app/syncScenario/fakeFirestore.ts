/**
 * In-memory stand-in for the `firebase/firestore` module, used only by the scenario tests. One server holds the
 * documents; `cache` is what this device saw last. Everything above the SDK (queues, merges, listeners) stays real.
 */
type Doc = Record<string, unknown>;
interface Ref { kind: 'doc' | 'collection'; path: string; id: string }
interface Listener { ref: Ref; next: (snap: unknown) => void; active: boolean }
interface Write { path: string; data: Doc; mergeFields?: string[]; merge?: boolean }

const DELETE = '__delete__';
const server = new Map<string, Doc>();
const cache = new Map<string, Doc>();
const listeners: Listener[] = [];
let online = true;
let waiting: Array<() => void> = [];
let readGate: Promise<void> | null = null;
let writeGate: Promise<void> | null = null;

const copy = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)) as T);
const isMap = (v: unknown): v is Doc => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const asError = (code: string) => Object.assign(new Error(`${code}: client is offline`), { code });

/** The real SDK rejects undefined values; so does this one. */
function assertStorable(value: unknown, path: string): void {
  if (value === undefined) throw new Error(`Unsupported field value: undefined (${path})`);
  if (Array.isArray(value)) value.forEach((v, i) => assertStorable(v, `${path}[${i}]`));
  else if (isMap(value)) for (const [k, v] of Object.entries(value)) assertStorable(v, `${path}.${k}`);
}

function mergeInto(base: Doc, patch: Doc): Doc {
  const out: Doc = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === DELETE) delete out[key];
    else out[key] = isMap(value) ? mergeInto(isMap(out[key]) ? out[key] : {}, value) : value;
  }
  return out;
}

function setPath(target: Doc, segments: string[], value: unknown): void {
  const [head, ...rest] = segments;
  if (rest.length) {
    if (!isMap(target[head])) target[head] = {};
    setPath(target[head] as Doc, rest, value);
  } else if (value === DELETE) delete target[head];
  else target[head] = value;
}
const getPath = (source: Doc, segments: string[]): unknown =>
  segments.reduce<unknown>((v, key) => (isMap(v) ? v[key] : undefined), source);

const docSnap = (path: string, data: Doc | undefined, fromCache: boolean) => ({
  id: path.split('/').pop() ?? '', ref: ref('doc', path), exists: () => data !== undefined,
  data: () => copy(data), metadata: { fromCache, hasPendingWrites: false },
});
function snapFor(target: Ref) {
  const store = online ? server : cache;
  if (target.kind === 'doc') {
    if (online && server.has(target.path)) cache.set(target.path, copy(server.get(target.path)!));
    return docSnap(target.path, store.get(target.path), !online);
  }
  const depth = target.path.split('/').length + 1;
  const docs = [...store].filter(([path]) => path.startsWith(`${target.path}/`) && path.split('/').length === depth)
    .map(([path, data]) => docSnap(path, data, !online));
  return { docs, size: docs.length, empty: docs.length === 0, metadata: { fromCache: !online, hasPendingWrites: false },
    forEach: (fn: (d: unknown) => void) => docs.forEach(fn), docChanges: () => docs.map((d) => ({ type: 'added', doc: d })) };
}
const emit = (l: Listener) => queueMicrotask(() => { if (l.active) l.next(snapFor(l.ref)); });
function notify(path: string): void {
  if (!online) return;
  const parent = path.split('/').slice(0, -1).join('/');
  listeners.filter((l) => l.active && (l.ref.path === path || l.ref.path === parent)).forEach(emit);
}

async function commit(writes: Write[]): Promise<void> {
  for (const w of writes) assertStorable(w.data, w.path);
  const frozen = copy(writes);
  await writeGate;
  if (!online) await new Promise<void>((resolve) => { waiting.push(resolve); });
  for (const { path, data, merge, mergeFields } of frozen) {
    const base = copy(server.get(path) ?? {});
    if (mergeFields) for (const field of mergeFields) setPath(base, field.split('/'), getPath(data, field.split('/')));
    server.set(path, mergeFields ? base : merge ? mergeInto(base, data) : mergeInto({}, data));
    cloud.writes.push({ path, data });
  }
  new Set(frozen.map((w) => w.path)).forEach(notify);
}

/** What a scenario controls: the network, the other device and the timing of reads and writes. */
export const cloud = {
  writes: [] as Array<{ path: string; data: Doc }>,
  reads: [] as string[],
  reset(): void {
    server.clear(); cache.clear(); listeners.length = 0; waiting = [];
    cloud.writes.length = 0; cloud.reads.length = 0;
    online = true; readGate = null; writeGate = null;
  },
  get: (path: string): Doc => copy(server.get(path) ?? {}),
  /** Another device wrote this; open listeners hear about it. */
  remoteWrite(path: string, data: Doc): void { server.set(path, mergeInto(server.get(path) ?? {}, copy(data))); notify(path); },
  /** The same, before its snapshot has reached this device. */
  setServer(path: string, data: Doc): void { server.set(path, mergeInto(server.get(path) ?? {}, copy(data))); },
  /** Puts a document in this device's cache, as an earlier session would have. */
  seedCache(path: string, data: Doc): void { cache.set(path, copy(data)); },
  setOnline(next: boolean): void {
    online = next;
    if (!next) return;
    waiting.splice(0).forEach((resume) => resume());
    listeners.filter((l) => l.active).forEach(emit);
  },
  /** Reads (or writes) started from now on wait until the returned function is called. */
  holdReads: () => hold((gate) => { readGate = gate; }),
  holdWrites: () => hold((gate) => { writeGate = gate; }),
  openListeners: (prefix: string) => listeners.filter((l) => l.active && l.ref.path.startsWith(prefix)).map((l) => l.ref.path),
  /** Delivers a snapshot to every listener ever opened on a path, closed ones too: one was already in flight. */
  deliverLate(path: string): void { listeners.filter((l) => l.ref.path === path).forEach((l) => l.next(snapFor(l.ref))); },
};
function hold(set: (gate: Promise<void> | null) => void): () => void {
  let release!: () => void;
  set(new Promise<void>((resolve) => { release = resolve; }));
  return () => { set(null); release(); };
}

function ref(kind: Ref['kind'], path: string): Ref { return { kind, path, id: path.split('/').pop() ?? '' }; }
const join = (base: unknown, segments: string[]) =>
  [...((base as Partial<Ref>).path ? [(base as Ref).path] : []), ...segments].join('/');
export const doc = (base: unknown, ...segments: string[]): Ref => ref('doc', join(base, segments));
export const collection = (base: unknown, ...segments: string[]): Ref => ref('collection', join(base, segments));
export const query = (base: Ref): Ref => base;
export const where = (): null => null;
export const limit = (): null => null;
export const orderBy = (): null => null;

async function read(target: Ref) {
  cloud.reads.push(target.path);
  const gate = readGate;
  // A held read answers with what the server held when it was asked.
  const early = gate && online ? snapFor(target) : null;
  await gate;
  if (early) return early;
  if (!online && target.kind === 'doc' && !cache.has(target.path)) throw asError('unavailable');
  return snapFor(target);
}
export const getDoc = read;
export const getDocFromServer = read;
export const getDocs = read;
export function onSnapshot(target: Ref, ...args: unknown[]): () => void {
  const listener: Listener = { ref: target, next: args.find((a) => typeof a === 'function') as Listener['next'], active: true };
  listeners.push(listener);
  emit(listener);
  return () => { listener.active = false; };
}

type SetOptions = { merge?: boolean; mergeFields?: Array<string | FieldPath> };
const toWrite = (target: Ref, data: Doc, options: SetOptions = {}): Write => ({
  path: target.path, data, merge: options.merge, mergeFields: options.mergeFields?.map(String),
});
export const setDoc = (target: Ref, data: Doc, options?: SetOptions) => commit([toWrite(target, data, options)]);
export async function updateDoc(target: Ref, first: Doc | FieldPath | string, ...rest: unknown[]): Promise<void> {
  if (!server.has(target.path)) throw asError('not-found');
  if (isMap(first) && !(first instanceof FieldPath)) return commit([toWrite(target, first, { mergeFields: Object.keys(first) })]);
  const data: Doc = {};
  const pairs = [first, ...rest];
  for (let i = 0; i < pairs.length; i += 2) setPath(data, String(pairs[i]).split('/'), pairs[i + 1]);
  return commit([toWrite(target, data, { mergeFields: pairs.filter((_, i) => i % 2 === 0).map(String) })]);
}
export async function deleteDoc(target: Ref): Promise<void> { server.delete(target.path); cache.delete(target.path); notify(target.path); }
export function writeBatch() {
  const writes: Write[] = [];
  return {
    set: (target: Ref, data: Doc, options?: SetOptions) => { writes.push(toWrite(target, data, options)); },
    delete: (target: Ref) => { server.delete(target.path); },
    commit: () => commit(writes),
  };
}
export async function runTransaction<T>(_db: unknown, run: (tx: object) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await writeGate;
    if (!online) throw asError('unavailable');
    const seen = new Map<string, string>();
    const writes: Write[] = [];
    const now = (path: string) => JSON.stringify(server.get(path) ?? null);
    const result = await run({
      get: async (target: Ref) => { seen.set(target.path, now(target.path)); return snapFor(target); },
      set: (target: Ref, data: Doc, options?: SetOptions) => { writes.push(toWrite(target, data, options)); },
    });
    // Like the real one: start over when somebody else changed what was read.
    if ([...seen].some(([path, before]) => now(path) !== before)) continue;
    await commit(writes);
    return result;
  }
  throw asError('aborted');
}
export class FieldPath {
  readonly segments: string[];
  constructor(...segments: string[]) { this.segments = segments; }
  toString(): string { return this.segments.join('/'); }
}
export const deleteField = (): string => DELETE;
export const serverTimestamp = (): number => Date.now();
export const enableNetwork = async (): Promise<void> => {};
export const disableNetwork = async (): Promise<void> => {};
