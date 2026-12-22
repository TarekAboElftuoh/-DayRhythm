/** Client for the native AI bridge. Contract: `aiBridgeTypes.ts`. */
import { getAndroidBridge, getBridgeWindow, getWindowsWebView } from '../../services/nativeBridgeTypes';
import {
  AI_BRIDGE_VERSION,
  AI_EVENTS,
  type AiBridgeWindow,
  type AiCaps,
  type AiOp,
  type AiOpArgs,
  type AiReplies,
  type AiReplyOp,
  type AiResult,
} from './aiBridgeTypes';

/** No `caps` answer within this long means the native app is too old for AI. */
export const AI_CAPS_TIMEOUT_MS = 1500;
const AI_REQUEST_TIMEOUT_MS = 10_000;

const REPLY_EVENTS: Record<AiReplyOp, string> = {
  'caps': AI_EVENTS.caps,
  'pack.status': AI_EVENTS.packProgress,
  'embed': AI_EVENTS.embedResult,
  'vp.status': AI_EVENTS.voiceprintStatus,
};

export interface AiSendOptions {
  uid?: string;
  /** Pass the id of a running `llm.prompt` to `llm.abort` it. */
  reqId?: string;
}

export interface AiRequestOptions {
  uid?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

let sequence = 0;
export const createAiReqId = (): string => `ai-${Date.now().toString(36)}-${++sequence}`;

function getAiPost(): ((message: string) => void) | undefined {
  const android = (getBridgeWindow() as AiBridgeWindow | undefined)?.DayRhythmAi;
  if (android?.postMessage) return (message) => android.postMessage?.(message);
  const windows = getWindowsWebView();
  if (windows?.postMessage) return (message) => windows.postMessage?.(message);
  return undefined;
}

/** Fire and forget. Returns false when no native AI channel took the message. */
export function aiSend<Op extends AiOp>(op: Op, args: AiOpArgs[Op], options: AiSendOptions = {}): boolean {
  const post = getAiPost();
  if (!post) return false;
  // `account.set` carries its uid as an arg.
  const { uid = (args as { uid?: string }).uid ?? '', reqId = createAiReqId() } = options;
  try {
    post(JSON.stringify({ ...args, type: 'ai', v: AI_BRIDGE_VERSION, op, reqId, uid }));
    return true;
  } catch {
    return false;
  }
}

/** `caps` has one possible answer; the others are matched to the request that asked. */
function isReply(op: AiReplyOp, detail: unknown, reqId: string, uid: string, args: object): boolean {
  if (!detail || typeof detail !== 'object') return false;
  const reply = detail as { reqId?: unknown; uid?: unknown; packId?: unknown };
  if (op === 'embed') return reply.reqId === reqId;
  if (op === 'pack.status') return reply.packId === (args as { packId?: string }).packId;
  if (op === 'vp.status') return reply.uid === uid;
  return true;
}

export function aiRequest<Op extends AiReplyOp>(
  op: Op,
  args: AiOpArgs[Op],
  options: AiRequestOptions = {},
): Promise<AiResult<AiReplies[Op]>> {
  const { uid = '', timeoutMs = AI_REQUEST_TIMEOUT_MS, signal } = options;
  const win = getBridgeWindow();
  if (signal?.aborted) return Promise.resolve({ ok: false, reason: 'aborted' });
  if (!win || !getAiPost()) {
    // An APK without the AI listener is an old app, not a browser.
    return Promise.resolve({ ok: false, reason: getAndroidBridge() ? 'timeout' : 'unavailable' });
  }
  const reqId = createAiReqId();
  const event = REPLY_EVENTS[op];
  return new Promise((resolve) => {
    const finish = (result: AiResult<AiReplies[Op]>) => {
      clearTimeout(timer);
      win.removeEventListener(event, onReply);
      signal?.removeEventListener('abort', onAbort);
      resolve(result);
    };
    const onReply = (e: Event) => {
      const { detail } = e as CustomEvent<unknown>;
      if (isReply(op, detail, reqId, uid, args)) finish({ ok: true, data: detail as AiReplies[Op] });
    };
    const onAbort = () => finish({ ok: false, reason: 'aborted' });
    const timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }), timeoutMs);
    win.addEventListener(event, onReply);
    signal?.addEventListener('abort', onAbort);
    if (!aiSend(op, args, { uid, reqId })) finish({ ok: false, reason: 'unavailable' });
  });
}

export function getAiCaps(options: AiRequestOptions = {}): Promise<AiResult<AiCaps>> {
  return aiRequest('caps', {}, { timeoutMs: AI_CAPS_TIMEOUT_MS, ...options });
}
