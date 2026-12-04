import type { GeminiRoute } from './config';
import { GEMINI_CHAT_NON_STREAM_TIMEOUT_MS, withModelConfig } from './config';
import { sanitizeGeminiOutputText } from '../geminiSanitizer/callParser';
import type { GeminiFunctionCall } from '../geminiSanitizer/callParser';

export async function fetchGeminiChatNonStream(
  requestBody: Record<string, unknown>,
  apiKey: string,
  modelOrder: string[],
  route: GeminiRoute
): Promise<{ text: string; fnCalls: GeminiFunctionCall[] } | null> {
  for (const modelCandidate of modelOrder) {
    const fallbackCtrl = new AbortController();
    const fallbackTimeout = setTimeout(
      () => fallbackCtrl.abort(),
      GEMINI_CHAT_NON_STREAM_TIMEOUT_MS
    );
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelCandidate}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Plain body (no thinking override) — this is the last-resort path.
        body: JSON.stringify(withModelConfig(requestBody, modelCandidate, route, false)),
        signal: fallbackCtrl.signal,
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string;
              functionCall?: { name: string; args?: Record<string, unknown> };
            }>;
          };
        }>;
      };
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      let text = '';
      const fnCalls: GeminiFunctionCall[] = [];
      for (const p of parts) {
        if (p.text) text += p.text;
        if (p.functionCall) fnCalls.push(p.functionCall);
      }
      if (text || fnCalls.length > 0) {
        const sanitized = sanitizeGeminiOutputText(text, fnCalls);
        return { text: sanitized.cleanText, fnCalls: sanitized.recoveredFnCalls };
      }
    } catch {
      continue;
    } finally {
      clearTimeout(fallbackTimeout);
    }
  }
  return null;
}
