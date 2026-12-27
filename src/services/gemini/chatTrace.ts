import type { GeminiRoute } from './config';

/** Speed facts of the last chat turn, in memory only. Never message text, key or URL. */
export interface ChatTrace {
  route: GeminiRoute | 'search';
  outcome: 'ok' | 'timeout' | 'busy' | 'error' | 'aborted';
  model?: string;
  attempts: number;
  hops: number;
  firstWordMs?: number;
  totalMs: number;
  promptTokens?: number;
  cachedTokens?: number;
  thinkingTokens?: number;
}

let lastTrace: ChatTrace | undefined;

export function recordChatTrace(trace: ChatTrace): void {
  lastTrace = trace;
}

export function getLastChatTrace(): ChatTrace | undefined {
  return lastTrace;
}
