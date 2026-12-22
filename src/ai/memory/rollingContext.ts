import { doc, onSnapshot } from 'firebase/firestore';
import { AI_CONTEXT_PREFIX, getAiAccount, isAiAccount, type AiAccountScope } from './accountScope';
import { memoryCollection, writeRow } from './scopedFirestore';

interface ContextTurn {
  id: string;
  text: string;
  at: number;
}

interface RollingContext {
  summary: string;
  turns: ContextTurn[];
  updatedAtMs: number;
  originClientId: string;
}

const DOC = 'rolling_context';
const COLLECTION = 'ai_state';
let context: RollingContext | undefined;
let pending = false;

export const getRollingContext = () => context;

function mergeTurns(a: readonly ContextTurn[], b: readonly ContextTurn[]): ContextTurn[] {
  return [...new Map([...a, ...b].map((turn) => [turn.id, turn])).values()]
    .sort((x, y) => x.at - y.at || x.id.localeCompare(y.id)).slice(-6);
}

function buildContext(turns: ContextTurn[], updatedAtMs: number, originClientId: string): RollingContext {
  return { turns, updatedAtMs, originClientId, summary: [...new Set(turns.map(({ text }) => text))].join('\n').slice(-1200) };
}

function parseContext(value: unknown): RollingContext | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const data = value as Partial<RollingContext>;
  if (!Array.isArray(data.turns) || typeof data.updatedAtMs !== 'number' || !Number.isFinite(data.updatedAtMs)
      || typeof data.originClientId !== 'string') return undefined;
  const turns = data.turns.slice(-6).flatMap((turn) =>
    typeof turn?.id === 'string' && typeof turn.text === 'string' && Number.isFinite(turn.at)
      ? [{ id: turn.id, text: turn.text.slice(0, 280), at: turn.at }] : []);
  return buildContext(turns, data.updatedAtMs, data.originClientId);
}

function cache(account: AiAccountScope): void {
  if (!context || !isAiAccount(account)) return;
  try { localStorage.setItem(AI_CONTEXT_PREFIX + account.uid, JSON.stringify(context)); } catch { /* optional cache */ }
}

function flush(account: AiAccountScope): void {
  if (!context || !pending || !isAiAccount(account)) return;
  cache(account);
  writeRow(account, COLLECTION, DOC, { ...context });
  pending = false;
}

export function subscribeRollingContext(account: AiAccountScope): () => void {
  try { context = parseContext(JSON.parse(localStorage.getItem(AI_CONTEXT_PREFIX + account.uid) ?? 'null')); }
  catch { context = undefined; }
  const stop = onSnapshot(doc(memoryCollection(account, COLLECTION), DOC), (snap) => {
    const remote = parseContext(snap.data());
    if (!remote || !isAiAccount(account)) return;
    const latest = !context || remote.updatedAtMs >= context.updatedAtMs ? remote : context;
    const joined = mergeTurns(context?.turns ?? [], remote.turns);
    context = buildContext(joined, latest.updatedAtMs, latest.originClientId);
    cache(account);
    // Concurrent offline writes can overwrite the document. A synced listener reconciles
    // the two histories once, using the deterministic ordering and six-turn bound.
    if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites &&
        joined.some((turn) => !remote.turns.some((other) => other.id === turn.id))) {
      pending = true;
      flush(account);
    }
  }, () => undefined);
  const pageHide = () => flush(account);
  globalThis.addEventListener?.('pagehide', pageHide);
  return () => {
    stop();
    globalThis.removeEventListener?.('pagehide', pageHide);
    context = undefined;
    pending = false;
  };
}

export function recordConfirmedTurn(
  account: AiAccountScope, id: string, input: string, outcome: string, originClientId: string,
): void {
  if (!account.uid || !isAiAccount(account)) return;
  const at = Date.now();
  const text = [input.trim(), outcome.trim()].filter(Boolean).join('\n').slice(0, 280);
  if (!text || context?.turns.some((turn) => turn.id === id)) return;
  context = buildContext(mergeTurns(context?.turns ?? [], [{ id, text, at }]), at, originClientId);
  pending = true;
  flush(account);
}
