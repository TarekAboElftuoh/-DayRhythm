import { roundError, type GeminiFailure } from './quotaState';
import type { GeminiModelPart } from '../../ai/toolLoop';
import { GEMINI_CHAT_NON_STREAM_TIMEOUT_MS, withModelConfig, type GeminiRoute } from './config';

export interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: GeminiModelPart[] }; groundingMetadata?: unknown }>;
  error?: GeminiFailure;
}

export interface ChatRoundRequest {
  body: Record<string, unknown>;
  apiKey: string;
  model: string;
  route: GeminiRoute;
  deadline: number;
  budget?: { remaining: number };
  signal?: AbortSignal;
  onGroundingMetadata?: (metadata: unknown) => void;
}

export function postChatRound(request: ChatRoundRequest, signal: AbortSignal, stream: boolean, thinking: boolean) {
  const { model, apiKey, body, route } = request;
  const method = stream ? 'streamGenerateContent?alt=sse&' : 'generateContent?';
  if (request.budget) {
    if (request.budget.remaining <= 0) throw new Error('تعذّر إكمال الطلب. جرّب مرة أخرى.');
    request.budget.remaining--;
  }
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${method}key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(withModelConfig(body, model, route, thinking)),
    signal,
  });
}

export async function withChatRoundTimeout<T>(
  request: ChatRoundRequest,
  firstBytesMs: number,
  receive: (signal: AbortSignal, clearFirstBytesTimeout: () => void) => Promise<T>,
): Promise<T> {
  if (request.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const remaining = request.deadline - Date.now();
  if (remaining <= 0) throw new Error('Gemini chat deadline exceeded');
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  request.signal?.addEventListener('abort', abort, { once: true });
  const deadline = setTimeout(abort, remaining);
  const firstBytes = setTimeout(abort, firstBytesMs);
  try {
    return await receive(ctrl.signal, () => clearTimeout(firstBytes));
  } finally {
    clearTimeout(deadline);
    clearTimeout(firstBytes);
    request.signal?.removeEventListener('abort', abort);
  }
}

export async function fetchGeminiChatNonStream(request: ChatRoundRequest): Promise<GeminiModelPart[]> {
  return withChatRoundTimeout(request, GEMINI_CHAT_NON_STREAM_TIMEOUT_MS, async (signal) => {
    const res = await postChatRound(request, signal, false, false);
    const data: GeminiResponse = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw roundError(res.status, data.error);
    const candidate = data.candidates?.[0];
    request.onGroundingMetadata?.(candidate?.groundingMetadata);
    const parts = candidate?.content?.parts ?? [];
    if (!hasAnswer(parts)) throw new Error('Empty Gemini response');
    return parts;
  });
}

export function hasAnswer(parts: GeminiModelPart[]): boolean {
  return parts.some((part) => (!part.thought && Boolean(part.text)) || typeof part.functionCall?.name === 'string');
}
