/**
 * Native AI bridge contract, shared by Android and Windows.
 * JS sends JSON `{ type:'ai', v:1, op, reqId, uid, ...args }` and only ever a packId, never a URL, path or hash.
 * Native answers with `window.dispatchEvent(new CustomEvent(<event>, { detail }))`.
 */
import type { DayRhythmBridgeWindow } from '../../services/nativeBridgeTypes';

export const AI_BRIDGE_VERSION = 1;

export const AI_EVENTS = {
  caps: 'dayrhythm:ai-caps',
  packProgress: 'dayrhythm:ai-pack-progress',
  embedResult: 'dayrhythm:local-embed-result',
  llmChunk: 'dayrhythm:local-llm-chunk',
  voiceResult: 'dayrhythm:voice-result',
  voiceprintStatus: 'dayrhythm:voiceprint-status',
} as const;

export type AiPackState =
  | 'absent' | 'queued' | 'downloading' | 'paused'
  | 'verifying' | 'ready' | 'corrupt' | 'error';

export type AiErrorCode =
  | 'no_space' | 'network' | 'metered_blocked' | 'hash_mismatch' | 'http' | 'engine_unavailable';

export interface AiPackStatus {
  packId: string;
  version: string;
  state: AiPackState;
  bytesDone: number;
  bytesTotal: number;
  installedBytes: number;
  errorCode?: AiErrorCode;
}

export interface AiCaps {
  v: number;
  platform: 'android' | 'windows';
  packs: AiPackStatus[];
  engines: { embed: boolean; llm: boolean; stt: boolean; voiceprint: boolean };
  totalRamMb?: number;
  freeDiskBytes?: number;
  llmAudio?: boolean;
  reason?: string;
}

export interface AiEmbedResult {
  reqId: string;
  vectors: number[][];
  latencyMs: number;
  error?: string;
}

export interface AiLlmChunk {
  reqId: string;
  deltaText: string;
  done: boolean;
  finishReason?: string;
  error?: string;
}

export interface AiVoiceprintStatus {
  uid: string;
  enrolledCount: number;
  ready: boolean;
  sampleQuality?: number;
  error?: string;
}

export interface AiLlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Rejects stray keys: the envelope would silently overwrite a `uid` passed as an arg. */
type NoArgs = Record<string, never>;
interface PackArgs { packId: string; allowMetered?: boolean }

export interface AiOpArgs {
  'caps': NoArgs;
  /** `""` means signed out. */
  'account.set': { uid: string };
  'pack.status': PackArgs;
  'pack.download': PackArgs;
  'pack.pause': PackArgs;
  'pack.resume': PackArgs;
  'pack.verify': PackArgs;
  'pack.delete': PackArgs;
  'embed': { texts: string[]; kind: 'query' | 'passage' };
  'llm.prompt': { messages: AiLlmMessage[]; jsonSchema: object; maxTokens: number; packId?: string };
  'llm.abort': NoArgs;
  'stt.start': { lang: string; packId?: string };
  'stt.stop': { lang?: string; packId?: string };
  'vp.enroll': { sampleIdx: number };
  'vp.cancel': NoArgs;
  'vp.status': NoArgs;
  'vp.clear': NoArgs;
}

export type AiOp = keyof AiOpArgs;

/** Ops with exactly one answer. `llm.prompt` streams, so it is not one of them. */
export interface AiReplies {
  'caps': AiCaps;
  'pack.status': AiPackStatus;
  'embed': AiEmbedResult;
  'vp.status': AiVoiceprintStatus;
}

export type AiReplyOp = keyof AiReplies;

export type AiResult<T> =
  | { ok: true; data: T }
  /** `timeout` also means an old native app; `unavailable` means no native app at all. */
  | { ok: false; reason: 'unavailable' | 'timeout' | 'aborted' };

export interface AiBridgeWindow extends DayRhythmBridgeWindow {
  DayRhythmAi?: { postMessage?: (message: string) => void };
}
