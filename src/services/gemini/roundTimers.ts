import { GeminiTimeoutError } from './quotaState';
import type { ChatRoundRequest } from './chatShared';

export const CHAT_IDLE_TIMEOUT_MS = 12_000;
export const CHAT_REPLY_CAP_MS = 60_000;
const LATE_TIMER_MS = 2_000;
const LATE_GRACE_MS = 3_000;

/**
 * A timer that fires far too late means the device slept: give buffered bytes one short
 * window to be read before treating the connection as dead. Returns the cancel function.
 */
export function lateAwareTimeout(fire: () => void, ms: number): () => void {
  const due = Date.now() + ms;
  let timer = setTimeout(() => {
    if (Date.now() - due > LATE_TIMER_MS) timer = setTimeout(fire, LATE_GRACE_MS);
    else fire();
  }, ms);
  return () => clearTimeout(timer);
}

/**
 * Waiting for first bytes: first-bytes timer + turn deadline.
 * Streaming (after the first `onBytes`): idle timer, reset by every chunk, + reply cap.
 */
export async function withChatRoundTimeout<T>(
  request: ChatRoundRequest,
  firstBytesMs: number,
  receive: (signal: AbortSignal, onBytes: () => void) => Promise<T>,
): Promise<T> {
  if (request.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const remaining = request.deadline - Date.now();
  if (remaining <= 0) throw new GeminiTimeoutError();
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  // A stalled body read may ignore the fetch signal, so the round is raced against it.
  const stopped = new Promise<never>((_, reject) => {
    ctrl.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  });
  request.signal?.addEventListener('abort', abort, { once: true });
  let timedOut = false;
  const expire = () => { timedOut = true; ctrl.abort(); };
  const stopDeadline = lateAwareTimeout(expire, remaining);
  const stopFirstBytes = lateAwareTimeout(expire, firstBytesMs);
  let stopIdle: (() => void) | undefined;
  let stopCap: (() => void) | undefined;
  const onBytes = () => {
    if (!stopCap) {
      stopFirstBytes();
      stopDeadline();
      stopCap = lateAwareTimeout(expire, CHAT_REPLY_CAP_MS);
    }
    stopIdle?.();
    stopIdle = lateAwareTimeout(expire, CHAT_IDLE_TIMEOUT_MS);
  };
  try {
    return await Promise.race([receive(ctrl.signal, onBytes), stopped]);
  } catch (error) {
    // `res.json().catch` can swallow the abort, so trust the flag rather than the error type.
    if (timedOut && !request.signal?.aborted) throw new GeminiTimeoutError();
    throw error;
  } finally {
    stopDeadline();
    stopFirstBytes();
    stopIdle?.();
    stopCap?.();
    request.signal?.removeEventListener('abort', abort);
  }
}
