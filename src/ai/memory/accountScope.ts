import { aiSend } from '../native/aiBridge';

export const AI_CONTEXT_PREFIX = 'dr_ai_ctx_';
export const AI_MODE_PREFIX = 'dr_ai_mode_';
const AI_VECTOR_PREFIX = 'dr_ai_vec_';

export interface AiAccountScope {
  readonly uid: string;
  readonly epoch: number;
  readonly signal: AbortSignal;
}

let controller = new AbortController();
let scope: AiAccountScope = { uid: '', epoch: 0, signal: controller.signal };
const listeners = new Set<() => void>();
let stopSync: (() => void) | undefined;

export const getAiAccount = () => scope;
export const isAiAccount = (account: AiAccountScope) => account === scope && !account.signal.aborted;

export function subscribeAiAccount(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function switchAiAccount(
  uid: string,
  startSync: (account: AiAccountScope) => () => void,
  persistedUid?: string | null,
): void {
  if (scope.epoch && !scope.signal.aborted && scope.uid === uid) return;
  const prior = scope;
  const oldController = controller;
  controller = new AbortController();
  scope = { uid, epoch: prior.epoch + 1, signal: controller.signal };
  oldController.abort();
  stopSync?.();
  stopSync = undefined;
  aiSend('account.set', { uid });
  const previousUid = prior.uid || persistedUid;
  if (previousUid && previousUid !== uid) {
    try {
      for (const prefix of [AI_CONTEXT_PREFIX, AI_MODE_PREFIX]) localStorage.removeItem(prefix + previousUid);
    } catch { /* storage may be unavailable */ }
    try { indexedDB.deleteDatabase(AI_VECTOR_PREFIX + previousUid); } catch { /* watch mode or webview */ }
  }
  if (uid) stopSync = startSync(scope);
  listeners.forEach((listener) => listener());
}

export function releaseAiAccount(): void {
  controller.abort();
  stopSync?.();
  stopSync = undefined;
}
