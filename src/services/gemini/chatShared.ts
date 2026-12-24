import { GeminiTimeoutError, roundError, type GeminiFailure } from './quotaState';
import type { GeminiModelPart } from '../../ai/toolLoop';
import {
  GEMINI_CHAT_NON_STREAM_TIMEOUT_MS, firstTokenMsFor, markModelUnavailable, thinkingConfigFor, withModelConfig, type GeminiRoute,
} from './config';
import { withChatRoundTimeout } from './roundTimers';

export { withChatRoundTimeout } from './roundTimers';

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
  cachedContentTokenCount?: number;
  thoughtsTokenCount?: number;
}

export interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: GeminiModelPart[] }; groundingMetadata?: unknown }>;
  usageMetadata?: GeminiUsageMetadata;
  error?: GeminiFailure;
}

export interface ChatRoundRequest {
  body: Record<string, unknown>;
  apiKey: string;
  model: string;
  route: GeminiRoute;
  deadline: number;
  budget?: { remaining: number };
  turnBudget?: { remaining: number };
  firstBytesMs?: number;
  onActivity?: () => void;
  signal?: AbortSignal;
  onGroundingMetadata?: (metadata: unknown) => void;
  onUsageMetadata?: (usage: GeminiUsageMetadata | undefined) => void;
  onTextDelta?: (text: string) => void;
}

let lastChatUsage: GeminiUsageMetadata | undefined;

export function recordLastChatUsage(usage: GeminiUsageMetadata | undefined): void {
  if (usage) lastChatUsage = usage;
}

export function getLastChatUsage(): GeminiUsageMetadata | undefined {
  return lastChatUsage;
}

export function mergeUsageMetadata(
  a: GeminiUsageMetadata | undefined,
  b: GeminiUsageMetadata | undefined,
): GeminiUsageMetadata | undefined {
  if (!a) return b;
  if (!b) return a;
  const add = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0));
  return {
    promptTokenCount: add(a.promptTokenCount, b.promptTokenCount),
    candidatesTokenCount: add(a.candidatesTokenCount, b.candidatesTokenCount),
    totalTokenCount: add(a.totalTokenCount, b.totalTokenCount),
    cachedContentTokenCount: add(a.cachedContentTokenCount, b.cachedContentTokenCount),
    thoughtsTokenCount: add(a.thoughtsTokenCount, b.thoughtsTokenCount),
  };
}

export function postChatRound(request: ChatRoundRequest, signal: AbortSignal, stream: boolean, thinking: boolean) {
  const { model, apiKey, body, route } = request;
  const method = stream ? 'streamGenerateContent?alt=sse&' : 'generateContent?';
  const budgets = [request.budget, request.turnBudget].flatMap((b) => (b ? [b] : []));
  if (budgets.some((b) => b.remaining <= 0)) throw new GeminiTimeoutError();
  for (const b of budgets) b.remaining--;
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${method}key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(withModelConfig(body, model, route, thinking)),
    signal,
  });
}

/** Sends one round; drops the thinking level only if the model rejects it. */
export async function postWithThinkingFallback(request: ChatRoundRequest, signal: AbortSignal, stream: boolean) {
  let res = await postChatRound(request, signal, stream, true);
  if (res.status === 400 && thinkingConfigFor(request.model, request.route)) {
    const error: GeminiResponse = await res.clone().json().catch(() => ({}));
    if (/thinking/i.test(error.error?.message ?? '')) res = await postChatRound(request, signal, stream, false);
  }
  if (res.status === 404) markModelUnavailable(request.model);
  return res;
}

export async function readChatStream(request: ChatRoundRequest): Promise<GeminiModelPart[]> {
  const firstBytesMs = request.firstBytesMs ?? firstTokenMsFor(request.route);
  return withChatRoundTimeout(request, firstBytesMs, async (signal, onBytes) => {
    const res = await postWithThinkingFallback(request, signal, true);
    if (!res.ok) {
      const data: GeminiResponse = await res.json().catch(() => ({}));
      throw roundError(res.status, data.error);
    }
    if (!res.body) throw new Error('Empty response body stream');
    signal.throwIfAborted();

    const parts: GeminiModelPart[] = [];
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let seenCall = false;
    const processLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return;
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') return;
      let parsed: GeminiResponse;
      try {
        parsed = JSON.parse(data);
      } catch {
        return;
      }
      if (parsed.error) throw roundError(200, parsed.error);
      if (parsed.usageMetadata) request.onUsageMetadata?.(parsed.usageMetadata);
      const candidate = parsed.candidates?.[0];
      request.onGroundingMetadata?.(candidate?.groundingMetadata);
      const chunkParts = candidate?.content?.parts ?? [];
      if (chunkParts.some((p) => typeof p.functionCall?.name === 'string')) seenCall = true;
      if (request.onTextDelta && !seenCall) {
        for (const part of chunkParts) {
          if (!part.thought && typeof part.text === 'string' && part.text) request.onTextDelta(part.text);
        }
      }
      parts.push(...chunkParts);
    };

    // Cancel unblocks a pending read; its `done` must not pass off a stalled partial as a reply.
    const cancel = () => { void reader.cancel().catch(() => {}); };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      for (;;) {
        const { done, value } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        if (value.length) {
          onBytes();
          request.onActivity?.();
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.forEach(processLine);
      }
      processLine(buffer + decoder.decode());
    } finally {
      signal.removeEventListener('abort', cancel);
      cancel();
      reader.releaseLock();
    }
    if (!hasAnswer(parts)) throw new Error('Empty Gemini response');
    return parts;
  });
}

export async function fetchGeminiChatNonStream(request: ChatRoundRequest): Promise<GeminiModelPart[]> {
  return withChatRoundTimeout(request, GEMINI_CHAT_NON_STREAM_TIMEOUT_MS, async (signal) => {
    const res = await postWithThinkingFallback(request, signal, false);
    const data: GeminiResponse = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw roundError(res.status, data.error);
    const candidate = data.candidates?.[0];
    request.onGroundingMetadata?.(candidate?.groundingMetadata);
    request.onUsageMetadata?.(data.usageMetadata);
    const parts = candidate?.content?.parts ?? [];
    if (!hasAnswer(parts)) throw new Error('Empty Gemini response');
    return parts;
  });
}

export function hasAnswer(parts: GeminiModelPart[]): boolean {
  return parts.some((part) => (!part.thought && Boolean(part.text)) || typeof part.functionCall?.name === 'string');
}
